import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const directory = new URL('../data/', import.meta.url);
const file = new URL('school.json', directory);
const accountFile = new URL('admin.json', directory);
const initialData = new URL('./school.seed.json', import.meta.url);

const socialPlatforms = [
  'facebook', 'instagram', 'youtube', 'twitter', 'linkedin', 'whatsapp', 'telegram', 'tiktok', 'snapchat',
];
const fields = {
  students: ['name', 'studentNumber', 'grade', 'section'],
  employees: ['name', 'employeeNumber', 'role', 'department', 'email'],
  profile: ['name', 'principal', 'email', 'phone', 'address', 'website', 'directorName', 'directorBio', ...socialPlatforms],
  inquiries: ['name', 'email', 'subject', 'message'],
};
const required = {
  students: ['name', 'studentNumber', 'grade'],
  employees: ['name', 'employeeNumber', 'role'],
  profile: ['name'],
  inquiries: fields.inquiries,
};
const identifiers = { students: 'studentNumber', employees: 'employeeNumber' };

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function readData() {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return JSON.parse(await readFile(initialData, 'utf8'));
  }
}

async function saveData(data) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = new URL(randomUUID() + '.tmp', directory);
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    fail(415, 'Send an application/json request.');
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 16384) chunks.push(chunk);
  }
  if (size > 16384) fail(413, 'The record is too large.');

  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    fail(400, 'Enter a valid JSON record.');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail(400, 'Enter a valid record.');
  }

  return input;
}

function isSocialUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

async function readRecord(request, module) {
  const input = await readJson(request);
  const record = {};
  for (const field of fields[module]) {
    const value = input[field] ?? '';
    const limit = field === 'message' || field === 'directorBio' ? 3000 : 500;
    if (typeof value !== 'string' || value.length > limit) {
      fail(400, 'Each field must contain no more than ' + limit + ' characters.');
    }
    record[field] = value.trim();
  }
  if (required[module].some(field => !record[field])) {
    fail(400, 'Fill in all required fields.');
  }
  if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) {
    fail(400, 'Enter a valid email address.');
  }
  if (module === 'profile' && socialPlatforms.some(key => record[key] && !isSocialUrl(record[key]))) {
    fail(400, 'Enter a full social media URL starting with https:// or http://.');
  }
  return record;
}

function processChange(data, method, module, id, record) {
  if (module === 'profile') {
    data.profile = record;
    return record;
  }

  const records = data[module];
  const index = records.findIndex(item => item.id === id);
  if (id && index === -1) fail(404, 'The record no longer exists.');
  if (method === 'DELETE') {
    records.splice(index, 1);
    return null;
  }

  const identifier = identifiers[module];
  if (records.some(item => item.id !== id &&
    item[identifier].toLowerCase() === record[identifier].toLowerCase())) {
    fail(409, 'That number is already in use.');
  }

  const saved = { id: id ?? randomUUID(), ...record };
  if (id) records[index] = saved;
  else records.push(saved);
  return saved;
}

// Serialize read-modify-write operations so simultaneous requests preserve both changes.
let pendingWrite = Promise.resolve();

function updateData(change) {
  const operation = pendingWrite.then(async () => {
    const data = await readData();
    const result = change(data);
    await saveData(data);
    return result;
  });
  pendingWrite = operation.catch(() => {});
  return operation;
}

const deriveKey = promisify(scrypt);
const sessions = new Map();
const sessionSeconds = 8 * 60 * 60;
const cookie = 'school_admin_session';
let loginAttempts = 0;
let loginWindowEnds = 0;

function sessionToken(request) {
  const match = /(?:^|; *)school_admin_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? '');
  return match?.[1];
}

function isSignedIn(token) {
  const expires = sessions.get(token);
  if (expires > Date.now()) return true;
  sessions.delete(token);
  return false;
}

function setSessionCookie(response, token, maxAge) {
  response.setHeader('Set-Cookie',
    cookie + '=' + token + '; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=' + maxAge);
}

async function login(request, response) {
  const { username, password } = await readJson(request);
  if (typeof username !== 'string' || typeof password !== 'string' ||
      username.length > 100 || password.length > 500) {
    fail(400, 'Enter a valid username and password.');
  }

  const now = Date.now();
  if (now >= loginWindowEnds) {
    loginWindowEnds = now + 60_000;
    loginAttempts = 0;
  }
  if (loginAttempts >= 8) fail(429, 'Too many sign-in attempts. Try again in one minute.');
  loginAttempts++;

  let account;
  try {
    account = JSON.parse(await readFile(accountFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    fail(503, 'The local admin account has not been set up. Run npm run admin:setup.');
  }
  const key = await deriveKey(password, account.salt, 64);
  if (!timingSafeEqual(key, Buffer.from(account.passwordHash, 'hex')) ||
      username !== account.username) {
    fail(401, 'Incorrect username or password.');
  }
  loginAttempts = 0;

  for (const [token, expires] of sessions) {
    if (expires <= now) sessions.delete(token);
  }
  sessions.delete(sessionToken(request));
  const token = randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + sessionSeconds * 1000);
  setSessionCookie(response, token, sessionSeconds);
  return [200, { username: account.username }];
}

async function handle(request, response) {
  const host = request.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
    (request.headers.origin && request.headers.origin !== 'http://' + host)) {
    fail(403, 'The school API is available on localhost.');
  }
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const method = request.method;
  if (pathname === '/api/social' && method === 'GET') {
    const { profile } = await readData();
    return [200, Object.fromEntries(socialPlatforms
      .filter(key => isSocialUrl(profile[key]))
      .map(key => [key, profile[key]]))];
  }

  if (pathname === '/api/director' && method === 'GET') {
    const { directorName = '', directorBio = '' } = (await readData()).profile;
    return [200, { directorName, directorBio }];
  }

  if (pathname === '/api/contact') {
    if (method === 'GET') {
      const { email, phone, address } = (await readData()).profile;
      return [200, { email, phone, address }];
    }
    if (method !== 'POST') fail(405, 'Method not allowed.');
    const inquiry = await readRecord(request, 'inquiries');
    await updateData(data => {
      const inquiries = data.inquiries ??= [];
      inquiries.push({ id: randomUUID(), receivedAt: new Date().toISOString(), ...inquiry });
    });
    return [201, { message: 'Your inquiry was sent.' }];
  }

  const token = sessionToken(request);
  if (pathname === '/api/admin/login' && method === 'POST') return login(request, response);
  if (pathname === '/api/admin/logout' && method === 'POST') {
    sessions.delete(token);
    setSessionCookie(response, '', 0);
    return [200, { signedIn: false }];
  }
  if (!isSignedIn(token)) fail(401, 'Sign in as an administrator to continue.');
  if (pathname === '/api/admin/session' && method === 'GET') return [200, { signedIn: true }];

  if (pathname === '/api/admin/inquiries') {
    if (method !== 'GET') fail(405, 'Method not allowed.');
    return [200, ((await readData()).inquiries ?? []).reverse()];
  }

  const route = /^\/api\/admin\/(students|employees|profile)(?:\/([0-9a-f-]{36}))?$/
    .exec(pathname);
  if (!route) fail(404, 'Endpoint not found.');
  const [, module, id] = route;

  if (method === 'GET' && !id) return [200, (await readData())[module]];

  const allowed = module === 'profile'
    ? method === 'PUT' && !id
    : id ? method === 'PUT' || method === 'DELETE' : method === 'POST';
  if (!allowed) fail(405, 'Method not allowed.');

  const record = method === 'DELETE' ? null : await readRecord(request, module);
  const saved = await updateData(data => processChange(data, method, module, id, record));
  return [method === 'POST' ? 201 : 200, saved];
}

export function createAdminApi() {
  return createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    try {
      const [status, body] = await handle(request, response);
      response.writeHead(status).end(JSON.stringify(body));
    } catch (error) {
      if (!error.status) console.error(error);
      response.writeHead(error.status ?? 500).end(JSON.stringify({
        message: error.status ? error.message : 'Could not read or save the school data.',
      }));
    }
  });
}
