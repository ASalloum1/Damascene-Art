// Runs the product search engine alone, as `npm run dev` does (ADR 0062). Its key comes from
// backend/.env; without one it does not start.
//
//   node tools/dev/serve-search.mjs [--port=7700]
import { parseArgs } from 'node:util';
import { createLayout, PORTS } from './layout.mjs';
import { serveSearchEngine } from './search-engine.mjs';

const { values } = parseArgs({ options: { port: { type: 'string', default: String(PORTS.search) } } });

let engine;
try {
  engine = serveSearchEngine(createLayout(), { port: Number(values.port) });
} catch (error) {
  console.error(`serve-search: ${error.message}`);
  process.exit(1);
}

engine.on('error', (error) => {
  console.error(`serve-search: could not start Meilisearch: ${error.message}`);
  process.exit(1);
});
engine.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => engine.kill(signal));
}
