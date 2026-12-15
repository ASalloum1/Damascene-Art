// `npm run live:ai`: the live AI round (#146). Starts the whole application with the #200
// launcher against a fresh copy of the owner-photo dataset (tools/dev/live/dataset.mjs), runs
// the live browser tests in frontend/customer-guest/tests-live against the real AI services.
// However it ends once the stack is up, it stops everything it started, then writes one report
// outside the repository.
//
//   npm run live:ai                       the whole round
//   npm run live:ai -- --serve            prepare and start the stack, then wait (writing tests);
//                                         the report records the runs made by hand
//   npm run live:ai -- --rebuild          rebuild the dataset from the owner's photo folder first
//   npm run live:ai -- <e2e run args>     anything else goes to `e2e run` (a test file, --grep …)
//
// Secret values are hidden in everything it prints (redact.mjs).
import { spawn } from 'node:child_process';
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { healthOf, buildParts } from './parts.mjs';
import { hasExited, isTreeRunning, signalTree, terminate } from './process-tree.mjs';
import { createLayout } from './layout.mjs';
import { formatHealth, waitForHealth } from './health.mjs';
import { redactor, redactStreams, secretValues } from './redact.mjs';
import { partRunning, readState, runningLauncher, stopRecorded } from './state.mjs';
import { sleep } from './wait.mjs';
import { datasetEnv, liveLayout, prepareRound, stopIndexing, syncVisualSearch } from './live/dataset.mjs';
import { HELD_OUT_PHOTOS, SCENE_INPUTS } from './live/inputs.mjs';
import { resumeAll } from './live/services.mjs';
import { collectRound, serveOutput, serviceHealth } from './live/collect.mjs';

const E2E_LOCK = path.join(homedir(), '.cache/damascene-art/e2e.lock');
// How long e2e may run, counted from its first output so the wait behind the lock is not.
const E2E_LIMIT_MS = 45 * 60_000;
const STOP = { signal: signalTree, isRunning: isTreeRunning, killAfterMs: 15_000, giveUpAfterMs: 20_000 };

function parseArgs(args) {
  const options = { serve: false, rebuild: false, e2eArgs: [] };
  for (const arg of args) {
    if (arg === '--serve') options.serve = true;
    else if (arg === '--rebuild') options.rebuild = true;
    else options.e2eArgs.push(arg);
  }
  return options;
}

function findPhoto(root, suffix) {
  const matches = readdirSync(root, { recursive: true })
    .map((entry) => String(entry))
    .filter((relative) => relative === suffix || relative.endsWith(`/${suffix}`));
  if (matches.length !== 1) throw new Error(`stageInputs: ${suffix} matches ${matches.length} photo(s) in ${root}, not one`);
  return path.join(root, matches[0]);
}

// Copies the photos the tests upload into the app's git-ignored output folder (e2e uploads
// files from inside the project only) and lists them in inputs.json.
function stageInputs(appDir, live) {
  const dir = path.join(appDir, '.e2e/live-inputs');
  mkdirSync(dir, { recursive: true });
  const heldOut = HELD_OUT_PHOTOS.map((photo, index) => {
    const source = findPhoto(live.photos, photo.path);
    const file = `held-out-${index + 1}${path.extname(source).toLowerCase()}`;
    copyFileSync(source, path.join(dir, file));
    return { file: `.e2e/live-inputs/${file}`, product: photo.product, source: photo.path };
  });
  const scenes = {};
  for (const [use, name] of Object.entries(SCENE_INPUTS)) {
    const source = path.join(live.sceneInputs, name);
    if (!existsSync(source)) throw new Error(`stageInputs: the scene photo ${source} is missing; set DAMASCENE_SCENE_INPUTS`);
    copyFileSync(source, path.join(dir, name));
    scenes[use] = { file: `.e2e/live-inputs/${name}`, source: name };
  }
  const inputs = { heldOut, scenes };
  writeFileSync(path.join(dir, 'inputs.json'), `${JSON.stringify(inputs, null, 2)}\n`);
  return inputs;
}

function waitForExit(child) {
  return child.exitCode !== null || child.signalCode !== null
    ? Promise.resolve(child.exitCode ?? 1)
    : new Promise((resolve) => child.once('exit', (code) => resolve(code ?? 1)));
}

// Writes a child's stdout and stderr to one log, and to the terminal when `echo` is set, a whole
// line at a time through `redact`, so a secret split across two chunks is still hidden. The log
// closes once both streams end.
function logLines(child, logFile, redact, { echo = false } = {}) {
  const log = createWriteStream(logFile, { flags: 'w' });
  const write = (line) => {
    const text = `${redact(line)}\n`;
    log.write(text);
    if (echo) process.stdout.write(text);
  };
  let open = 2;
  for (const stream of [child.stdout, child.stderr]) {
    let pending = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop();
      lines.forEach(write);
    });
    stream.on('end', () => {
      if (pending) write(pending);
      if (--open === 0) log.end();
    });
  }
}

// The #200 launcher, unchanged, with the dataset copy in its environment. Its own output goes
// to the round folder; the health table is printed here once every part answers. `onStart`
// receives the child as soon as it exists.
async function startLauncher(layout, env, logFile, redact, onStart) {
  const launcher = spawn(process.execPath, [path.join(layout.root, 'tools/dev/cli.mjs'), 'dev'], {
    cwd: layout.root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  onStart(launcher);
  logLines(launcher, logFile, redact);
  const deadline = Date.now() + 60_000;
  while (!runningLauncher(layout.stateDir) || readState(layout.stateDir)?.launcher?.pid !== launcher.pid) {
    if (launcher.exitCode !== null) throw new Error(`startLauncher: npm run dev exited with code ${launcher.exitCode}; see ${logFile}`);
    if (Date.now() > deadline) throw new Error(`startLauncher: npm run dev did not start its parts within 60 s; see ${logFile}`);
    await sleep(250);
  }
  return launcher;
}

async function waitForParts(layout) {
  const jobs = () => readState(layout.stateDir)?.jobs ?? [];
  const alive = (name) => jobs().some((job) => job.name === name && partRunning(job));
  // Models load into the GPU and the chatbot reads its index, so allow a few minutes.
  const rows = await waitForHealth(healthOf(buildParts(layout)), {
    deadlineMs: 300_000,
    intervalMs: 2000,
    isRunning: alive,
    hasExited: (name) => !alive(name),
  });
  formatHealth(rows);
  return rows;
}

// e2e behind the shared lock, in its own process group so the round can stop all of it (a
// detached group does not get the terminal's Ctrl+C). `onStart` receives the child.
async function runE2e(layout, env, args, logFile, redact, onStart) {
  const appDir = path.join(layout.root, 'frontend/customer-guest');
  mkdirSync(path.dirname(E2E_LOCK), { recursive: true });
  const child = spawn('flock', [E2E_LOCK, 'npx', 'e2e', 'run',
    '--config', 'e2e.live.config.ts', '--no-cache', '--debug', '--reporter', 'list,markdown', ...args], {
    cwd: appDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  onStart(child);
  logLines(child, logFile, redact, { echo: true });
  let timer;
  let stopping;
  const startLimit = () => {
    timer ??= setTimeout(() => {
      console.error(`✗ e2e ran for more than ${E2E_LIMIT_MS / 60_000} minutes; stopping it`);
      stopping = terminate([child], STOP);
    }, E2E_LIMIT_MS);
  };
  child.stdout.once('data', startLimit);
  child.stderr.once('data', startLimit);
  try {
    const status = await waitForExit(child);
    // waitForExit sees only flock. After the limit, e2e is still tearing down and writing its
    // report, so wait for its whole group before the round is collected.
    await stopping;
    const cutShort = stopping ? `e2e ran for more than ${E2E_LIMIT_MS / 60_000} minutes and was stopped` : undefined;
    return { status, cutShort };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const layout = createLayout();
  const secrets = secretValues(layout);
  redactStreams(secrets);
  const redact = redactor(secrets);
  const options = parseArgs(process.argv.slice(2));
  const live = liveLayout();

  if (runningLauncher(layout.stateDir)) {
    console.error('✗ npm run dev is already running; the round starts its own run on a copy of the live dataset. Stop it (npm run stop) and run the round again.');
    return 1;
  }

  // What the round has started, so a signal at any point stops all of it: e2e first (a test may
  // pause a service again), then every service resumed, as a paused one ignores SIGTERM, then
  // the stack. One stop runs however many times it is asked for.
  const started = { launcher: null, e2e: null };
  // What the report needs, set once the stack is up: stopAll writes it after stopping, so the
  // logs are complete and the generations are on record however the round ends.
  let report = null;
  let stopping;
  const stopParts = async () => {
    await stopIndexing();
    if (started.e2e) await terminate([started.e2e], STOP);
    resumeAll(layout.stateDir);
    if (started.launcher) {
      await stopRecorded(layout.stateDir, { out: (line) => console.log(`[stop] ${line}`) });
      // A launcher stopped before it recorded its state is not in the state file. It shares this
      // process group, so it is signalled alone.
      await terminate([started.launcher], {
        ...STOP,
        signal: (child, signal) => !hasExited(child) && child.kill(signal),
        isRunning: (child) => !hasExited(child),
      });
    }
  };
  const stopAll = () => (stopping ??= (async () => {
    try {
      await stopParts();
    } finally {
      // Written even when stopping failed: the generations must stay on record.
      if (report) console.log(`\nreport: ${await collectRound(report)}`);
    }
  })());
  // A closed terminal sends SIGHUP and fails later writes to it, which must not end the round
  // before its report.
  for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      console.log(`\n${signal}: stopping the round`);
      // Ctrl+C is how a --serve round ends; it cuts short a test round whose tests still run.
      if (report && !report.serve && !report.testsEnded) report.stoppedReason ??= `the round was stopped with ${signal}`;
      stopAll()
        .catch((error) => console.error(`✗ stopAll: ${error.message}`))
        .finally(() => process.exit(130));
    });
  }

  try {
    const round = await prepareRound(layout, live, { rebuild: options.rebuild });
    console.log(`round folder: ${round.dir}`);
    const appDir = path.join(layout.root, 'frontend/customer-guest');
    const inputs = stageInputs(appDir, live);
    const env = datasetEnv(round);

    await startLauncher(layout, env, path.join(round.dir, 'launcher.log'), redact, (child) => { started.launcher = child; });
    report = { layout, live, round, env, inputs, serve: options.serve, redact };
    console.log('npm run dev started on the round dataset; waiting for every part…');
    const health = await waitForParts(layout);
    report.services = await serviceHealth(layout);
    // A signal during the waits above has already begun the stop: start nothing more, and do not
    // blame the parts it stopped.
    if (stopping) return 130;
    syncVisualSearch(layout, env, { out: console.log });

    const testEnv = {
      ...process.env,
      LIVE_ROUND_DIR: round.dir,
      LIVE_ROUND_DB: round.database,
      LIVE_STATE_DIR: layout.stateDir,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--network-family-autoselection-attempt-timeout=3000'].filter(Boolean).join(' '),
    };
    if (options.serve) {
      console.log('\nThe stack is up on the round dataset. Run tests from frontend/customer-guest with:');
      for (const key of ['LIVE_ROUND_DIR', 'LIVE_ROUND_DB', 'LIVE_STATE_DIR', 'NODE_OPTIONS']) console.log(`  export ${key}='${testEnv[key]}'`);
      // A folder per run: e2e's runner (dist/run/runner.js) wipes the results folder and replaces
      // report.json at each run, and the report reads every run's.
      console.log(`  npx e2e run --config e2e.live.config.ts --no-cache --output ${serveOutput(round.stamp)}/$(date +%H%M%S) <file>:<line>`);
      console.log('Ctrl+C stops everything and writes the report.');
      await waitForExit(started.launcher);
      return 0;
    }

    const down = health.filter((row) => row.state === 'down');
    if (down.length) {
      report.notRunReason = `${down.map((row) => row.name).join(', ')} did not come up`;
      console.error(`✗ not running the tests: ${report.notRunReason}; every case is unverified`);
      return 1;
    }
    const e2eLog = path.join(round.dir, 'e2e.log');
    const { status, cutShort } = await runE2e(layout, testEnv, options.e2eArgs, e2eLog, redact, (child) => { started.e2e = child; });
    report.testsEnded = true;
    report.stoppedReason ??= cutShort;
    return status;
  } catch (error) {
    if (report) report.stoppedReason ??= error.message;
    throw error;
  } finally {
    await stopAll();
  }
}

process.exitCode = await main().catch((error) => {
  console.error(`✗ live round: ${error.message}`);
  return 1;
});
