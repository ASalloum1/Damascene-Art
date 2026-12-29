// The six checks share a built shop, never its writable database or sessions.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLayout } from '../../../tools/dev/layout.mjs';
import { redactor, secretValues } from '../../../tools/dev/redact.mjs';
import { REVERB_APP_KEY } from '../../e2e-stack.mjs';
import { apps, demoHost } from './journey-apps.mjs';

const [name, size] = process.argv.slice(2);
const folder = path.resolve(process.env.JOURNEY_DIR || '.e2e/journey-shop');
function run(command, args, cwd, overrides) {
  const env = { ...process.env, ...overrides, TYPESAFE_API_KEY: '' };
  const secrets = Object.entries(env).filter(([key]) => /(KEY|SECRET|TOKEN|PASSWORD)$/i.test(key));
  const redact = redactor([...secretValues(createLayout()), ...secrets.map(([, value]) => value)]);
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  if (result.stdout) process.stdout.write(redact(result.stdout));
  if (result.stderr) process.stderr.write(redact(result.stderr));
  if (result.status !== 0) throw new Error(`${command} failed (${result.error?.code ?? result.signal ?? result.status})`);
}

if (name === 'prepare') {
  mkdirSync(path.dirname(folder), { recursive: true });
  mkdirSync(folder);
  run('php', ['artisan', 'demo:build', '--database=' + path.join(folder, 'shop.sqlite')], '../../backend', {
    APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
    APP_URL: 'http://' + demoHost, APP_CONFIG_CACHE: '/dev/null/config.php',
    DEMO_NAMES_PATH: '', MAIL_MAILER: 'array',
  });
  for (const { app, base } of apps) {
    run('npm', ['run', 'build', '--', '--outDir', path.join(folder, app)], '../' + app, {
      APP_BASE_PATH: base, VITE_REVERB_APP_KEY: REVERB_APP_KEY, VITE_API_BASE_URL: '',
    });
  }
} else {
  if (!/^(order|last|transfer|cash|messages|approval|branch)$/.test(name) || (size && size !== '--phone')) {
    throw new Error('Choose prepare, order, last, transfer, cash, messages, approval or branch. Add --phone for 390×844.');
  }
  const output = mkdtempSync(path.join(tmpdir(), 'journey-' + name + (size ? '-phone-' : '-laptop-')));
  console.log('Journey evidence', output);
  const report = path.join('.e2e', path.basename(output));
  run('npm', ['exec', '--', 'e2e', 'run', '--config', 'e2e.journeys.config.ts',
    'journeys/' + name + '.e2e.ts', '--exclude-tag', 'live-model', '--strict-cache', '--retries', '0', '--output', report], '.', {
    JOURNEY_LOG: report + '.log',
    JOURNEY_DIR: realpathSync(folder), JOURNEY_PHONE: size ? '1' : '0',
    E2E_DATABASE_PATH: path.join(output, 'run.sqlite'),
  });
}
