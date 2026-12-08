import { spawn } from 'node:child_process';
import { createAdminApi } from './admin-api.mjs';

const api = createAdminApi();
api.on('error', error => {
  console.error('Could not start the admin API:', error.message);
  process.exitCode = 1;
});

api.listen(0, '127.0.0.1', () => {
  const angular = spawn(process.execPath, [
    'node_modules/@angular/cli/bin/ng.js', 'serve', '--host', '127.0.0.1',
    '--proxy-config', 'server/proxy.cjs', ...process.argv.slice(2),
  ], {
    stdio: 'inherit',
    env: { ...process.env, SCHOOL_ADMIN_API_PORT: String(api.address().port) },
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => angular.kill(signal));
  }

  angular.on('error', error => {
    console.error('Could not start Angular:', error.message);
    process.exitCode = 1;
    api.close();
  });
  angular.on('exit', code => {
    process.exitCode = code ?? 0;
    api.close();
  });
});
