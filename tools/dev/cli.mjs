// The commands behind the root package.json:
//   npm run dev [-- --no-ai] [-- --ports]   check, prepare the database, tidy up, start every part, report health
//   npm run stop                             stop what npm run dev started, from another terminal
//   npm run doctor [-- --no-ai] [-- --ports] the same checks and, while npm run dev runs, its health
//   npm run secrets:sync                     copy the shared keys, the search engine's key, the Jev key, the Gmail credentials and the Google keys into each .env
//   npm run search:install                   install the product search engine, which npm run dev then starts
// Secret values are read only to hide them in the output (redact.mjs); they are never passed to a part.
import path from 'node:path';
import { checkAppUrl, checkUploads } from './checks/backend.mjs';
import { checkGitHooks } from './checks/git-hooks.mjs';
import { checkGoogle } from './checks/google.mjs';
import { checkIndexes } from './checks/indexes.mjs';
import { checkInstalled } from './checks/install.mjs';
import { checkKeys } from './checks/keys.mjs';
import { checkMail } from './checks/mail.mjs';
import { checkPorts } from './checks/ports.mjs';
import { checkSearchEngine } from './checks/search-engine.mjs';
import { checkPythonEnvironments, checkSettingsDrift } from './checks/python.mjs';
import { databaseStatus, fillPhotoSearch, prepareDatabase, readGallery, tidyRestorations } from './database.mjs';
import { runDoctor } from './doctor.mjs';
import { formatFindings, hasFailure, hasProblem } from './findings.mjs';
import { formatHealth, waitForHealth } from './health.mjs';
import { createLayout, displayPath } from './layout.mjs';
import { buildParts, healthOf, jobsOf, leaveOutUnready, portsOf } from './parts.mjs';
import { isTreeRunning } from './process-tree.mjs';
import { redactStreams, secretValues } from './redact.mjs';
import { installSearchEngine } from './search-engine.mjs';
import { syncSecrets } from './secrets.mjs';
import { partRunning, readState, runningLauncher, stopRecorded } from './state.mjs';
import { runSupervised } from './supervisor.mjs';

const USAGE = `Usage: node tools/dev/cli.mjs <command> [options]

Commands:
  dev            check, prepare the database, then start every part in this terminal
  stop           stop what npm run dev started
  doctor         run the checks, and the health checks while npm run dev runs; starts nothing
  secrets:sync   copy the shared keys, the search engine's key, the Jev key, the Gmail credentials and the Google keys from the secrets files into each .env
  search:install install the product search engine outside the repository, and make its key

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



function preflight(layout, { ai }) {
  const services = ai ? Object.values(layout.services) : [];
  return [
    ...checkInstalled(layout),
    ...checkGitHooks(layout),
    ...checkUploads(layout),
    ...checkKeys(layout, { ai }),
    ...checkAppUrl(layout),
    ...checkMail(layout),
    ...checkGoogle(layout),
    ...checkSearchEngine(layout),
    ...checkPythonEnvironments(layout, services),
    ...checkSettingsDrift(layout, services),
  ];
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
function addresses(parts) {
  const rows = [
    ...parts.filter((part) => part.address).map((part) => [part.name, part.address]),
    ...parts.filter((part) => !part.frontend && !part.skipped && part.port).map((part) => [part.name, `http://127.0.0.1:${part.port}`]),
  ];
  const width = Math.max(...rows.map(([name]) => name.length));
  return rows.map(([name, address]) => `${name.padEnd(width)}  ${address}`);
}

async function dev(layout, { ai = true, mode = 'unified' }) {
  const earlier = earlierRun(layout);
  if (earlier) {
    console.error(`✗ ${earlier}`);
    return 1;
  }

  const { findings: checked, leftOut } = leaveOutUnready(layout, preflight(layout, { ai }));
  const parts = buildParts(layout, { ai, mode, leftOut });
  const findings = [...checked, ...(await checkPorts(portsOf(parts)))];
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
  formatFindings(tidyRestorations(layout).filter((finding) => finding.level !== 'ok'));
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
        for (const line of addresses(parts)) say(line);
        say(`logs: ${displayPath(layout, path.join(layout.stateDir, 'logs'))}/<part>.log`);
        say('Ctrl+C stops everything (or npm run stop from another terminal).');
        if (rows.some((row) => row.name === 'visual-search' && row.state === 'up')) formatFindings(await fillPhotoSearch(layout), say);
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
  'search:install': (layout) => installSearchEngine(layout),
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
