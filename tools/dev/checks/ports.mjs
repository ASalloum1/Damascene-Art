// Preflight: the fixed ports are free, and who holds a busy one.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fail, ok } from '../findings.mjs';

// 'busy' when something already listens on host:port. Vite listens on `localhost`,
// which can be ::1 only, so both loopback addresses are tried.
function probeListen(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error) => resolve(['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes(error.code) ? 'unavailable' : 'busy'));
    server.listen({ host, port, exclusive: true }, () => server.close(() => resolve('free')));
  });
}

export async function isPortBusy(port) {
  for (const host of ['127.0.0.1', '::1']) {
    if ((await probeListen(host, port)) === 'busy') return true;
  }
  return false;
}

// The executable's name, without its arguments (which could carry secrets).
function processName(pid, fallback) {
  try {
    const argv0 = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')[0];
    if (argv0) return path.basename(argv0);
  } catch {
    // Not Linux, or not ours to read.
  }
  return fallback;
}

// The process listening on a local TCP port, from `ss` or `lsof`; null when neither can tell.
export function findPortOwner(port) {
  const ss = spawnSync('ss', ['-Hltnp', `sport = :${port}`], { encoding: 'utf8' });
  const fromSs = ss.stdout?.match(/users:\(\("([^"]+)",pid=(\d+)/);
  if (fromSs) return { name: processName(fromSs[2], fromSs[1]), pid: Number(fromSs[2]) };
  const lsof = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc'], { encoding: 'utf8' });
  const pid = lsof.stdout?.match(/^p(\d+)$/m)?.[1];
  const name = lsof.stdout?.match(/^c(.+)$/m)?.[1];
  return pid ? { name: processName(pid, name ?? 'a process'), pid: Number(pid) } : null;
}

export async function checkPorts(parts) {
  const findings = [];
  for (const { name, port } of parts) {
    if (!(await isPortBusy(port))) {
      findings.push(ok(name, `port ${port} (${name}) is free`));
      continue;
    }
    const owner = findPortOwner(port);
    const holder = owner ? `${owner.name} (pid ${owner.pid})` : 'another process';
    findings.push(fail(name, `port ${port} (${name}) is in use by ${holder}`,
      `stop ${owner ? `pid ${owner.pid}` : 'that process'}; if it is left over from npm run dev, run npm run stop. The ports are fixed, so the launcher does not move to another one.`));
  }
  return findings;
}
