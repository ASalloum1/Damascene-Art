import { spawn } from 'node:child_process';

const mode = process.argv[2] || 'unified';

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
      env: {},
    },
    {
      name: 'admin',
      color: '\x1b[32m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'Admin-panel'],
      env: {},
    },
    {
      name: 'store',
      color: '\x1b[35m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'store-manager-dashboard'],
      env: {},
    },
  ],
};

const jobs = jobsByMode[mode];

if (!jobs) {
  console.error(`Unknown mode "${mode}". Use "unified" or "ports".`);
  process.exit(1);
}

const reset = '\x1b[0m';
const children = new Set();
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

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    child.kill('SIGTERM');
  }
  setTimeout(() => {
    for (const child of children) {
      child.kill('SIGKILL');
    }
  }, 1500).unref();
  process.exit(code);
}

for (const job of jobs) {
  const child = spawn(job.cmd, job.args, {
    cwd: process.cwd(),
    env: { ...process.env, ...job.env },
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });

  children.add(child);
  child.stdout.on('data', prefixedWriter(job.color, job.name, process.stdout));
  child.stderr.on('data', prefixedWriter(job.color, job.name, process.stderr));

  child.on('exit', (code, signal) => {
    children.delete(child);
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

    if (children.size === 0) {
      process.exit(0);
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
