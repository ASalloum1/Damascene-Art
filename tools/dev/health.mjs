// Health of the running parts: each part with an address must answer it with a success
// status within the timeout; a part without one (the queue worker) is up while its
// processes run. Parts: { name, url, opensAt, fix, skipped }; rows: { name, state: 'up' | 'down' | 'skipped', detail, fix }.
import { sleep } from './wait.mjs';

export async function probe(url, { timeoutMs = 5000 } = {}) {
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    await response.body?.cancel();
    return { up: response.status < 400, status: response.status, detail: `HTTP ${response.status} from ${url}` };
  } catch (error) {
    if (error.name === 'TimeoutError') return { up: false, detail: `no answer within ${timeoutMs / 1000}s from ${url}` };
    const code = error.cause?.code;
    if (code === 'ECONNREFUSED') return { up: false, detail: `not listening on ${url}` };
    return { up: false, detail: `${code ?? error.message} from ${url}` };
  }
}

export async function checkHealth(parts, { timeoutMs = 5000, isRunning = () => false } = {}) {
  return Promise.all(parts.map(async (part) => {
    if (part.skipped) return { name: part.name, state: 'skipped', detail: part.skipped };
    const { up, status, detail } = part.url
      ? await probe(part.url, { timeoutMs })
      : { up: isRunning(part.name), detail: isRunning(part.name) ? 'its processes are running' : 'its processes have stopped' };
    // An app behind the gateway is probed on its own Vite port, which the backend refuses as an
    // origin; an up row names the gateway address people open instead (a down row keeps the port).
    if (up && part.opensAt) return { name: part.name, state: 'up', detail: `HTTP ${status} behind the gateway, open ${part.opensAt}` };
    return up ? { name: part.name, state: 'up', detail } : { name: part.name, state: 'down', detail, fix: part.fix };
  }));
}

// Right after a start: parts load models and caches, so each part is probed until it is up,
// its processes have exited, the run is stopping, or the deadline passes.
export async function waitForHealth(parts, {
  timeoutMs = 5000,
  intervalMs = 1000,
  deadlineMs = 120_000,
  isRunning = () => false,
  hasExited = () => false,
  isStopping = () => false,
} = {}) {
  const deadline = Date.now() + deadlineMs;
  return Promise.all(parts.map(async (part) => {
    for (;;) {
      const [row] = await checkHealth([part], { timeoutMs, isRunning });
      if (row.state !== 'down' || hasExited(part.name) || isStopping() || Date.now() >= deadline) return row;
      await sleep(intervalMs);
    }
  }));
}

const ICONS = { up: '✓', down: '✗', skipped: '-' };

export function formatHealth(rows, out = console.log) {
  const width = Math.max(...rows.map((row) => row.name.length));
  for (const row of rows) {
    out(`${ICONS[row.state]} ${row.name.padEnd(width)}  ${row.state.padEnd(7)}  ${row.detail}`);
    if (row.state === 'down' && row.fix) out(`  ${' '.repeat(width)}  fix: ${row.fix}`);
  }
}

export const anyDown = (rows) => rows.some((row) => row.state === 'down');
