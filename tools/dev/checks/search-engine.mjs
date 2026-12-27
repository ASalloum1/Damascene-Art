// Preflight: whether the product search engine starts (ADR 0062). The shop's search reads the
// database without it, so nothing here stops the start.
import { ok, warn } from '../findings.mjs';
import { searchEngineProblem, VERSION } from '../search-engine.mjs';

export function checkSearchEngine(layout) {
  const problem = searchEngineProblem(layout);
  return problem
    ? [warn('search-engine', `the shop's search reads the database: ${problem.message}`, problem.fix)]
    : [ok('search-engine', `Meilisearch ${VERSION} is installed and has its key`)];
}
