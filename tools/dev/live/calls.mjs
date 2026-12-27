// Counts the requests an AI service answered during a round, from the uvicorn access lines the
// launcher copies into .dev/logs/<part>.log (one log per run). Health checks are left out: they
// are the launcher's own polling, not work the round asked for.
const ACCESS_LINE = /"(GET|POST|PUT|PATCH|DELETE) ([^ ?"]+)(?:\?[^ "]*)? HTTP\/[\d.]+" (\d{3})/;

export function countCalls(logText) {
  const calls = {};
  for (const line of logText.split('\n')) {
    const match = ACCESS_LINE.exec(line);
    if (!match) continue;
    const [, method, route, status] = match;
    if (route === '/health') continue;
    // A restoration is asked about many times under its own id (32 hex digits).
    const key = `${method} ${route.replace(/\/[0-9a-f]{32}(?=\/|$)/, '/{id}')}`;
    calls[key] ??= { total: 0, byStatus: {} };
    calls[key].total += 1;
    calls[key].byStatus[status] = (calls[key].byStatus[status] ?? 0) + 1;
  }
  return calls;
}

// The provider requests a service made (httpx logs each one), by model: the scene service's
// image generations, which are what a round pays for.
const PROVIDER_LINE = /HTTP Request: POST \S+\/models\/([^:/\s]+):\w+ "HTTP\/[\d.]+ (\d{3})/;

export function countProviderCalls(logText) {
  const calls = {};
  for (const line of logText.split('\n')) {
    const match = PROVIDER_LINE.exec(line);
    if (!match) continue;
    const [, model, status] = match;
    calls[model] ??= { total: 0, byStatus: {} };
    calls[model].total += 1;
    calls[model].byStatus[status] = (calls[model].byStatus[status] ?? 0) + 1;
  }
  return calls;
}
