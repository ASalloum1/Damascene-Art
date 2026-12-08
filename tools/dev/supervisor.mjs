// Runs parts side by side in the foreground: each line prefixed with the part's name in
// its colour and copied to the part's own log file, a state file for `npm run stop`, and
// one shutdown path for Ctrl+C, a closed terminal and a part that stops.
//
// An essential part that stops takes everything down, naming the part. An optional part
// (an AI service) that stops leaves the rest running with a warning.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';
import { isTreeRunning, isWindows, signalTree } from './process-tree.mjs';
import { describe, removeState, writeState } from './state.mjs';

const RESET = '\x1b[0m';
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

// Replaces every known secret value in a line. Short values would match ordinary text.
export function redactor(secrets) {
  const values = [...new Set(secrets.filter((value) => typeof value === 'string' && value.length >= 6))]
    .sort((a, b) => b.length - a.length);
  return (line) => values.reduce((text, value) => text.split(value).join('[redacted]'), line);
}

function lineSplitter(onLine) {
  let buffer = '';
  return {
    write(chunk) {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) if (line) onLine(line);
    },
    flush() {
      if (buffer) onLine(buffer);
      buffer = '';
    },
  };
}

export async function runSupervised({
  jobs,
  stateDir,
  logDir,
  secrets = [],
  meta = {},
  stdin = 'ignore',
  killAfterMs = 10_000,
  giveUpAfterMs = 15_000,
  out = process.stdout,
  err = process.stderr,
  onStarted,
}) {
  mkdirSync(logDir, { recursive: true });
  const redact = redactor(secrets);
  const running = [];
  let stopping = false;
  let finished;
  const done = new Promise((resolve) => { finished = resolve; });
  const say = (stream, text) => stream.write(`[dev] ${text}\n`);

  function shutdown(code) {
    if (stopping) return;
    stopping = true;
    for (const { child } of running) signalTree(child, 'SIGTERM');

    const startedAt = Date.now();
    let killSent = false;
    const poll = setInterval(() => {
      const alive = running.filter(({ child }) => isTreeRunning(child));
      const elapsed = Date.now() - startedAt;
      if (alive.length && elapsed < giveUpAfterMs) {
        if (!killSent && elapsed >= killAfterMs) {
          killSent = true;
          for (const { child } of alive) signalTree(child, 'SIGKILL');
        }
        return;
      }
      clearInterval(poll);
      if (alive.length) {
        say(err, `shutdown: gave up waiting for ${alive.map(({ job }) => job.name).join(', ')}; their ports may still be in use (npm run stop)`);
      } else {
        removeState(stateDir);
      }
      for (const { splitters, log } of running) {
        for (const splitter of splitters) splitter.flush();
        log.end();
      }
      finished(code);
    }, 100);
  }

  for (const job of jobs) {
    const logFile = path.join(logDir, `${job.name}.log`);
    const log = createWriteStream(logFile, { flags: 'w' });
    const child = spawn(job.cmd, job.args ?? [], {
      cwd: job.cwd ?? process.cwd(),
      env: { ...process.env, ...job.env },
      stdio: [stdin, 'pipe', 'pipe'],
      shell: isWindows,
      // POSIX: make the child a process-group leader so shutdown can signal the group.
      // Windows: `detached` would open a separate console window, so it stays off there.
      detached: !isWindows,
    });
    const prefix = `${job.color ?? ''}[${job.name}]${job.color ? RESET : ''}`;
    const writer = (stream) => lineSplitter((line) => {
      const safe = redact(line);
      stream.write(`${prefix} ${safe}\n`);
      log.write(`${safe.replace(ANSI, '')}\n`);
    });
    const splitters = [writer(out), writer(err)];
    child.stdout.on('data', (chunk) => splitters[0].write(chunk));
    child.stderr.on('data', (chunk) => splitters[1].write(chunk));
    running.push({ job, child, log, logFile, splitters });

    const stopped = (how) => {
      if (stopping) return;
      if (job.essential) {
        say(err, `✗ ${job.name} stopped (${how}); stopping everything. Its log: ${logFile}`);
        shutdown(1);
        return;
      }
      say(err, `! ${job.name} stopped (${how}); the rest keeps running. Its log: ${logFile}`);
      if (running.every((entry) => !isTreeRunning(entry.child))) shutdown(0);
    };
    child.on('error', (error) => stopped(`could not start: ${error.message}`));
    child.on('exit', (code, signal) => {
      for (const splitter of splitters) splitter.flush();
      stopped(signal ? `signal ${signal}` : `exit code ${code}`);
    });
  }

  writeState(stateDir, {
    ...meta,
    startedAt: new Date().toISOString(),
    launcher: describe(process.pid),
    jobs: running.map(({ job, child, logFile }) => ({ ...describe(child.pid), name: job.name, port: job.port ?? null, log: logFile })),
  });

  const onSignal = () => shutdown(0);
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  // Detached children no longer get the terminal's hangup signal, so pass it on when the terminal closes.
  process.on('SIGHUP', onSignal);

  if (onStarted && !stopping) {
    Promise.resolve()
      .then(() => onStarted({ running, shutdown, isStopping: () => stopping }))
      .catch((error) => {
        say(err, `✗ ${error.message}`);
        shutdown(1);
      });
  }

  const code = await done;
  process.off('SIGINT', onSignal);
  process.off('SIGTERM', onSignal);
  process.off('SIGHUP', onSignal);
  return code;
}
