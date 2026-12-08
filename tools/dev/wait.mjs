// Waiting, for the health checks and for stopping processes.
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Checks `condition` every 100 ms until it holds (true) or timeoutMs passes (false).
export async function waitFor(condition, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() >= deadline) return false;
    await sleep(100);
  }
  return true;
}
