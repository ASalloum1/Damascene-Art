// Runs Laravel's development server alone, through the shared PHP part, so it gets
// backend/php/uploads.ini, the upload-limit check and the public/storage link that serves
// uploaded images. `npm run dev` and `composer dev` use it.
//
//   node tools/dev/serve-backend.mjs [--host=127.0.0.1] [--port=8000]
import { parseArgs } from 'node:util';
import { linkPublicStorage, startBackendServer } from './php-server.mjs';

const { values } = parseArgs({
  options: {
    host: { type: 'string', default: '127.0.0.1' },
    port: { type: 'string', default: '8000' },
  },
});

let server;
try {
  linkPublicStorage();
  server = startBackendServer({ host: values.host, port: Number(values.port) });
} catch (error) {
  console.error(`serve-backend: ${error.message}`);
  process.exit(1);
}

server.on('error', (error) => {
  console.error(`serve-backend: could not start php: ${error.message}`);
  process.exit(1);
});
server.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => server.kill(signal));
}
