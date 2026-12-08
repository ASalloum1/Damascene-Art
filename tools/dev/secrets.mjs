// `npm run secrets:sync`: copies the keys shared between Laravel and the AI services from
// the secrets file outside the repository into both .env files of each pair. Only those
// keys are copied; every other line stays as it is. Values are never printed.
import { existsSync } from 'node:fs';
import { createEnvFile, readEnvFile, setEnvValues } from './env-file.mjs';
import { KEY_PAIRS, shown } from './layout.mjs';

export function syncSecrets(layout, out = console.log) {
  const source = readEnvFile(layout.secretsFile);
  if (!source.exists) {
    out(`✗ secrets file ${layout.secretsFile} not found.`);
    out(`  Create it with one KEY=value line each for ${KEY_PAIRS.map((pair) => pair.secret).join(', ')}, then run npm run secrets:sync again.`);
    return 1;
  }

  let status = 0;
  const updates = new Map();
  const add = (file, key, value) => {
    if (!updates.has(file)) updates.set(file, new Map());
    updates.get(file).set(key, value);
  };
  for (const pair of KEY_PAIRS) {
    const service = layout.services[pair.service];
    const value = source.values.get(pair.secret);
    if (!value) {
      out(`✗ ${pair.secret} is missing or empty in ${layout.secretsFile}; ${shown(layout, layout.backend.envFile)} and ${shown(layout, service.envFile)} were left unchanged for it.`);
      status = 1;
      continue;
    }
    add(layout.backend.envFile, pair.laravelKey, value);
    add(service.envFile, pair.serviceKey, value);
  }

  for (const [file, values] of updates) {
    const name = shown(layout, file);
    const created = !existsSync(file);
    if (created) {
      createEnvFile(file, file.replace(/\.env$/, '.env.example'));
      out(`✓ ${name}: created from .env.example`);
    }
    const changed = setEnvValues(file, values);
    for (const key of changed) out(`✓ ${name}: ${key} updated`);
    if (!created && changed.length === 0) out(`✓ ${name}: already in sync`);
  }
  return status;
}
