import { randomBytes, scryptSync } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const directory = new URL('../data/', import.meta.url);
const username = 'admin';
const password = randomBytes(15).toString('base64url');
const salt = randomBytes(16).toString('hex');
const passwordHash = scryptSync(password, salt, 64).toString('hex');

try {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(new URL('admin.json', directory),
    JSON.stringify({ username, salt, passwordHash }, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 });
  console.log('Username:', username);
  console.log('Password:', password);
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error('An admin account already exists in data/admin.json.');
  process.exitCode = 1;
}
