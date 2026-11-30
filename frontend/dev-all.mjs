import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const mode = process.argv[2] || 'unified';
const isWindows = process.platform === 'win32';

// On shutdown: SIGTERM first, SIGKILL after the grace period, and give up after the deadline.
const KILL_AFTER_MS = 1500;
const GIVE_UP_AFTER_MS = 3000;
const POLL_MS = 100;
const standalonePorts = {
  customer: process.env.CUSTOMER_PORT || '5173',
  admin: process.env.ADMIN_PORT || '5174',
  store: process.env.STORE_PORT || '5175',
};
const standaloneEnv = {
  VITE_STANDALONE_CUSTOMER_PORT: standalonePorts.customer,
  VITE_STANDALONE_ADMIN_PORT: standalonePorts.admin,
  VITE_STANDALONE_STORE_PORT: standalonePorts.store,
};

const jobsByMode = {
  unified: [
    {
      name: 'gateway',
      color: '\x1b[33m',
      cmd: 'node',
      args: ['dev-gateway.mjs'],
      env: {},
    },
    {
      name: 'customer',
      color: '\x1b[34m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'customer-guest'],
      env: { PORT: '5176' },
    },
    {
      name: 'admin',
      color: '\x1b[32m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'Admin-panel'],
      env: { PORT: '5177', APP_BASE_PATH: '/admin/' },
    },
    {
      name: 'store',
      color: '\x1b[35m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'store-manager-dashboard'],
      env: { PORT: '5178', APP_BASE_PATH: '/store/' },
    },
  ],
  ports: [
    {
      name: 'customer',
      color: '\x1b[34m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'customer-guest'],
      env: { ...standaloneEnv, PORT: standalonePorts.customer },
    },
    {
      name: 'admin',
      color: '\x1b[32m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'Admin-panel'],
      env: { ...standaloneEnv, PORT: standalonePorts.admin },
    },
    {
      name: 'store',
      color: '\x1b[35m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'store-manager-dashboard'],
      env: { ...standaloneEnv, PORT: standalonePorts.store },
    },
  ],
};

const jobs = jobsByMode[mode];

if (!jobs) {
  console.error(`Unknown mode "${mode}". Use "unified" or "ports".`);
  process.exit(1);
}

const reset = '\x1b[0m';
// Every spawned job, kept after it exits so shutdown can wait for its whole process tree.
const children = [];
let shuttingDown = false;

function prefixedWriter(color, name, target) {
  return (chunk) => {
    const text = chunk.toString();
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      if (!line) continue;
      target.write(`${color}[${name}]${reset} ${line}\n`);
    }
  };
}

function hasExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

// Signals the job's whole process tree. Signalling only the child would stop the
// `npm` (or Windows `cmd.exe`) wrapper and leave the `vite` it started holding its port.
function signalTree(child, signal) {
  if (child.pid === undefined) return;

  if (isWindows) {
    // Windows has no process groups or graceful signals: end the tree by parent PID.
    // The tree is only reachable while the shell at its root is alive, and /F is already final.
    if (signal !== 'SIGTERM' || hasExited(child)) return;
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }

  try {
    // Each child leads its own process group (spawned with `detached`), so -pid reaches all of it.
    process.kill(-child.pid, signal);
  } catch {
    // ESRCH: the group is already gone.
  }
}

// Linux only: whether the group has a member that is not a zombie. When `npm` exits before
// its `vite`, the orphaned `vite` is reaped by PID 1, and a slow init (some containers) can
// leave it a zombie for seconds. A zombie holds no port but still counts for kill(-pgid, 0).
function linuxGroupHasLiveMember(pgid) {
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    let stat;
    try {
      stat = readFileSync(`/proc/${entry}/stat`, 'utf8');
    } catch {
      continue;
    }
    // After the ")" that closes the command name: state, ppid, pgrp, ...
    const [state, , pgrp] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    if (Number(pgrp) === pgid && state !== 'Z') return true;
  }
  return false;
}

function isTreeRunning(child) {
  if (child.pid === undefined) return false;
  if (!hasExited(child)) return true;
  // On Windows, taskkill already ran synchronously, so the child's exit is the whole tree's exit.
  if (isWindows) return false;

  try {
    process.kill(-child.pid, 0);
  } catch (error) {
    return error.code !== 'ESRCH';
  }
  return process.platform === 'linux' ? linuxGroupHasLiveMember(child.pid) : true;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const { child } of children) {
    signalTree(child, 'SIGTERM');
  }

  const startedAt = Date.now();
  let killSent = false;

  const poll = setInterval(() => {
    const running = children.filter(({ child }) => isTreeRunning(child));
    const elapsed = Date.now() - startedAt;

    if (running.length === 0) {
      clearInterval(poll);
      process.exit(code);
    }

    if (elapsed >= GIVE_UP_AFTER_MS) {
      const names = running.map(({ job }) => job.name).join(', ');
      console.error(`shutdown: gave up waiting for ${names}; their ports may still be in use`);
      clearInterval(poll);
      process.exit(code);
    }

    if (!killSent && elapsed >= KILL_AFTER_MS) {
      killSent = true;
      for (const { child } of running) {
        signalTree(child, 'SIGKILL');
      }
    }
  }, POLL_MS);
}

for (const job of jobs) {
  const child = spawn(job.cmd, job.args, {
    cwd: process.cwd(),
    env: { ...process.env, ...job.env },
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: isWindows,
    // POSIX: make the child a process-group leader so shutdown can signal the group.
    // Windows: `detached` would open a separate console window, so it stays off there.
    detached: !isWindows,
  });

  children.push({ job, child });
  child.stdout.on('data', prefixedWriter(job.color, job.name, process.stdout));
  child.stderr.on('data', prefixedWriter(job.color, job.name, process.stderr));

  child.on('error', (error) => {
    if (shuttingDown) return;
    console.error(`${job.name} failed to start: ${error.message}`);
    shutdown(1);
  });

  child.on('exit', (code, signal) => {
    if (shuttingDown) return;

    if (signal) {
      console.error(`${job.name} exited with signal ${signal}`);
      shutdown(1);
      return;
    }

    if (code !== 0) {
      console.error(`${job.name} exited with code ${code}`);
      shutdown(code || 1);
      return;
    }

    if (children.every(({ child: other }) => hasExited(other))) {
      shutdown(0);
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
// Detached children no longer get the terminal's hangup signal, so pass it on when the terminal closes.
process.on('SIGHUP', () => shutdown(0));
