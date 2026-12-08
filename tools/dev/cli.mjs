// The commands behind the root package.json:
//   npm run dev [-- --no-ai] [-- --ports]   check, prepare the database, start every part, report health
//   npm run stop                             stop what npm run dev started, from another terminal
//   npm run doctor [-- --no-ai] [-- --ports] the same checks and, while npm run dev runs, its health
//   npm run secrets:sync                     copy the shared key pairs into each .env
// Secret values are read only to hide them in the output (redact.mjs); they are never passed to a part.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  checkAppUrl, checkIndexes, checkKeys, checkPorts, checkPythonEnvironments, checkSettingsDrift,
  fail, formatFindings, hasFailure, hasProblem, ok,
} from './checks.mjs';
import { databaseStatus, prepareDatabase, readGallery } from './database.mjs';
import { runDoctor } from './doctor.mjs';
import { readEnvFile } from './env-file.mjs';
import { formatHealth, waitForHealth } from './health.mjs';
import { createLayout, PORTS, displayPath } from './layout.mjs';
import { buildParts, healthOf, jobsOf, portsOf } from './parts.mjs';
import { checkUploadLimits, UPLOAD_REQUIREMENTS, UPLOADS_INI_DIR } from './php-server.mjs';
import { isTreeRunning } from './process-tree.mjs';
import { syncSecrets } from './secrets.mjs';
import { redactStreams } from './redact.mjs';
import { partRunning, readState, runningLauncher, stopRecorded } from './state.mjs';
import { runSupervised } from './supervisor.mjs';

const USAGE = `Usage: node tools/dev/cli.mjs <command> [options]

Commands:
  dev            check, prepare the database, then start every part in this terminal
  stop           stop what npm run dev started
  doctor         run the checks, and the health checks while npm run dev runs; starts nothing
  secrets:sync   copy the shared key pairs from the secrets file into each .env

Options (dev, doctor):
  --no-ai        leave the AI services out
  --ports        each frontend on its own port (5173, 5174, 5175) instead of one gateway on 5173`;

function parseOptions(args) {
  const options = {};
  for (const arg of args) {
    if (arg === '--no-ai') options.ai = false;
    else if (arg === '--ports') options.mode = 'ports';
    else throw new Error(`unknown option ${arg}\n\n${USAGE}`);
  }
  return options;
}

// ---------------------------------------------------------------------------- checks

function checkInstalled(layout) {
  const findings = [];
  if (!existsSync(path.join(layout.backend.dir, 'vendor', 'autoload.php'))) {
    findings.push(fail('backend', 'backend/vendor is missing', 'cd backend && composer install'));
  }
  for (const app of Object.values(layout.apps)) {
    const where = displayPath(layout, app.dir);
    if (existsSync(path.join(app.dir, 'node_modules'))) findings.push(ok(app.name, `${where}/node_modules is installed`));
    else findings.push(fail(app.name, `${where}/node_modules is missing`, `cd ${where} && npm ci`));
  }
  // The store-manager dashboard's QR scanner needs its patched ZXing (applied by npm postinstall).
  const store = layout.apps.store.dir;
  if (existsSync(path.join(store, 'node_modules'))) {
    const verify = spawnSync(process.execPath, ['scripts/apply-zxing-patch.mjs', '--verify'], { cwd: store, encoding: 'utf8' });
    const where = displayPath(layout, store);
    if (verify.status === 0) findings.push(ok('store', `${where} has its ZXing patch`));
    else findings.push(fail('store', `${where} is missing its ZXing patch (apply-zxing-patch.mjs --verify: ${(verify.stderr || verify.error?.message || '').trim().split('\n').at(-1)})`, `cd ${where} && npm ci (its postinstall applies the patch; see patches/README.md)`));
  }
  return findings;
}

function checkUploads(layout) {
  const ini = displayPath(layout, path.join(UPLOADS_INI_DIR, 'uploads.ini'));
  try {
    const { problems } = checkUploadLimits();
    if (!problems.length) return [ok('backend', `PHP upload limits allow ${Object.values(UPLOAD_REQUIREMENTS).map((requirement) => requirement.reason).join(' and ')}`)];
    return problems.map((problem) => fail('backend', problem, `check ${ini}; the backend loads it through PHP_INI_SCAN_DIR`));
  } catch (error) {
    return [fail('backend', `could not read the PHP upload limits: ${error.message}`, 'install PHP 8.4 and make sure php is on PATH')];
  }
}

function preflight(layout, { ai }) {
  const services = ai ? Object.values(layout.services) : [];
  return [
    ...checkInstalled(layout),
    ...checkUploads(layout),
    ...checkKeys(layout, { ai }),
    ...checkAppUrl(layout),
    ...checkPythonEnvironments(layout, services),
    ...checkSettingsDrift(layout, services),
  ];
}

// Values to hide in the output: every key, secret, token and password in the .env files and
// every value in the secrets file.
function secretValues(layout) {
  const values = [];
  const files = [layout.backend.envFile, ...Object.values(layout.services).map((service) => service.envFile)];
  for (const file of files) {
    for (const [key, value] of readEnvFile(file).values) {
      if (/(KEY|SECRET|TOKEN|PASSWORD)$/i.test(key) && value) values.push(value);
    }
  }
  for (const value of readEnvFile(layout.secretsFile).values.values()) if (value) values.push(value);
  return values;
}

// A run already in progress, or parts an earlier run left behind (the queue worker has no
// port, so the port check alone would miss it).
function earlierRun(layout) {
  const launcher = runningLauncher(layout.stateDir);
  if (launcher) return `npm run dev is already running (pid ${launcher.pid}); stop it with Ctrl+C in its terminal, or npm run stop`;
  const left = (readState(layout.stateDir)?.jobs ?? []).filter(partRunning);
  if (left.length) {
    return `parts of an earlier npm run dev are still running: ${left.map((job) => `${job.name} (pid ${job.pid})`).join(', ')}; run npm run stop first`;
  }
  return null;
}

// ---------------------------------------------------------------------------- commands

// The address of every part: the three apps, then the parts behind them.
function addresses(mode, parts) {
  const apps = mode === 'ports'
    ? [['customer', `http://localhost:${PORTS.customer}/`], ['admin', `http://localhost:${PORTS.admin}/`], ['store', `http://localhost:${PORTS.store}/`]]
    : [['customer', `http://localhost:${PORTS.gateway}/`], ['admin', `http://localhost:${PORTS.gateway}/admin/`], ['store', `http://localhost:${PORTS.gateway}/store/`]];
  const services = parts.filter((part) => !part.frontend && !part.skipped && part.port).map((part) => [part.name, `http://127.0.0.1:${part.port}`]);
  const rows = [...apps, ...services];
  const width = Math.max(...rows.map(([name]) => name.length));
  return rows.map(([name, address]) => `${name.padEnd(width)}  ${address}`);
}

async function dev(layout, { ai = true, mode = 'unified' }) {
  const earlier = earlierRun(layout);
  if (earlier) {
    console.error(`✗ ${earlier}`);
    return 1;
  }

  const parts = buildParts(layout, { ai, mode });
  const findings = [...preflight(layout, { ai }), ...(await checkPorts(portsOf(parts)))];
  formatFindings(findings.filter((finding) => finding.level !== 'ok'));
  if (hasFailure(findings)) {
    console.error('\n✗ npm run dev started nothing. Fix the problems above and run it again; npm run doctor repeats these checks.');
    return 1;
  }
  console.log(`✓ ${findings.filter((finding) => finding.level === 'ok').length} checks passed${hasProblem(findings) ? ', with the warnings above' : ''}`);

  try {
    prepareDatabase(layout);
  } catch (error) {
    console.error(`✗ ${error.message}`);
    return 1;
  }
  if (ai) {
    const services = Object.values(layout.services);
    formatFindings(checkIndexes(layout, { services, gallery: readGallery(layout) }).filter((finding) => finding.level !== 'ok'));
  }

  const health = healthOf(parts);
  return runSupervised({
    jobs: jobsOf(parts),
    stateDir: layout.stateDir,
    logDir: path.join(layout.stateDir, 'logs'),
    secrets: secretValues(layout),
    meta: { mode, ai, parts: health },
    onStarted: async ({ running, isStopping }) => {
      const say = (line = '') => console.log(`[dev] ${line}`);
      try {
        const children = new Map(running.map(({ job, child }) => [job.name, child]));
        const alive = (name) => children.has(name) && isTreeRunning(children.get(name));
        say('waiting for every part to answer…');
        const rows = await waitForHealth(health, { isRunning: alive, hasExited: (name) => !alive(name), isStopping });
        if (isStopping()) return;
        say('health:');
        formatHealth(rows, say);
        say();
        for (const line of addresses(mode, parts)) say(line);
        say(`logs: ${displayPath(layout, path.join(layout.stateDir, 'logs'))}/<part>.log`);
        say('Ctrl+C stops everything (or npm run stop from another terminal).');
      } catch (error) {
        say(`! waitForHealth failed: ${error.message}`);
      }
    },
  });
}

async function stop(layout) {
  let status = await stopRecorded(layout.stateDir);
  // The frontends started alone (npm run dev in frontend/) keep their own record.
  const frontendState = path.join(layout.stateDir, 'frontend');
  if (readState(frontendState)) status = Math.max(status, await stopRecorded(frontendState));
  return status;
}

async function doctor(layout, options) {
  // While npm run dev runs, check what it actually started unless told otherwise.
  const state = runningLauncher(layout.stateDir) ? readState(layout.stateDir) : null;
  const ai = options.ai ?? state?.ai ?? true;
  const mode = options.mode ?? state?.mode ?? 'unified';
  return runDoctor({
    stateDir: layout.stateDir,
    parts: portsOf(buildParts(layout, { ai, mode })),
    preflight: async () => {
      const database = databaseStatus(layout);
      const services = ai ? Object.values(layout.services) : [];
      const gallery = ai && !hasProblem(database) ? readGallery(layout) : null;
      return [...preflight(layout, { ai }), ...database, ...checkIndexes(layout, { services, gallery })];
    },
  });
}

const COMMANDS = {
  dev: (layout, args) => dev(layout, parseOptions(args)),
  stop: (layout) => stop(layout),
  doctor: (layout, args) => doctor(layout, parseOptions(args)),
  'secrets:sync': (layout) => syncSecrets(layout),
};

const [command, ...args] = process.argv.slice(2);
if (!COMMANDS[command]) {
  console.error(USAGE);
  process.exitCode = command ? 1 : 0;
} else {
  try {
    const layout = createLayout();
    // From here on, nothing printed shows a secret value, not even a subprocess's error output.
    redactStreams(secretValues(layout));
    process.exitCode = await COMMANDS[command](layout, args);
  } catch (error) {
    console.error(`✗ ${command}: ${error.message}`);
    process.exitCode = 1;
  }
}
