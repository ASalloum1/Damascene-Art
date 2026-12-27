// `npm run secrets:sync`: copies the keys shared between Laravel and the AI services from
// the secrets file outside the repository into both .env files of each pair, copies the Jev
// key (ADR 0052), the Gmail credentials (ADR 0054) and the Google keys (ADR 0057) from their own
// files into backend/.env and the search engine's key (ADR 0062) beside them, then gives each frontend the Reverb key of backend/.env. Only those
// keys are written; every other line stays as it is. Values are never printed.
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { viteReverbKey } from './checks/keys.mjs';
import { createEnvFile, readEnvFile, setEnvValues } from './env-file.mjs';
import { displayPath, GMAIL_KEYS, GOOGLE_KEYS, KEY_PAIRS, SEARCH_KEY } from './layout.mjs';

const JEV_KEY = 'TYPESAFE_API_KEY';

// Writes each file's keys, creating a missing file from its template when it has one.
function write(layout, updates, out) {
  for (const [file, { values, example }] of updates) {
    const name = displayPath(layout, file);
    const created = !existsSync(file);
    if (created) {
      mkdirSync(path.dirname(file), { recursive: true });
      createEnvFile(file, example);
      out(`✓ ${name}: created${example && existsSync(example) ? ' from .env.example' : ''}`);
    }
    const changed = setEnvValues(file, values);
    for (const key of changed) out(`✓ ${name}: ${key} updated`);
    if (!created && changed.length === 0) out(`✓ ${name}: already in sync`);
  }
}

function collect() {
  const updates = new Map();
  const add = (file, key, value, example = null) => {
    if (!updates.has(file)) updates.set(file, { values: new Map(), example });
    updates.get(file).values.set(key, value);
  };
  return { updates, add };
}

export function syncSecrets(layout, out = console.log) {
  const source = readEnvFile(layout.secretsFile);
  if (!source.exists) {
    out(`✗ secrets file ${layout.secretsFile} not found.`);
    out(`  Create it with one KEY=value line each for ${KEY_PAIRS.map((pair) => pair.laravelKey).join(', ')}, then run npm run secrets:sync again.`);
    return 1;
  }

  let status = 0;
  const pairs = collect();
  for (const pair of KEY_PAIRS) {
    const service = layout.services[pair.service];
    const value = source.values.get(pair.laravelKey);
    if (!value) {
      out(`✗ ${pair.laravelKey} is missing or empty in ${layout.secretsFile}; ${displayPath(layout, layout.backend.envFile)} and ${displayPath(layout, service.envFile)} were left unchanged for it.`);
      status = 1;
      continue;
    }
    pairs.add(layout.backend.envFile, pair.laravelKey, value, layout.backend.exampleFile);
    pairs.add(service.envFile, pair.serviceKey, value, service.exampleFile);
  }
  // Optional, so a missing one never fails the sync: without the Jev key reviews stay pending
  // analysis, the Gmail credentials only matter once MAIL_MAILER=gmail, which is set by hand,
  // without the Google keys the site hides its Google button, and without the search engine's key
  // the shop's search reads the database.
  const optional = [[layout.secretsFile, [SEARCH_KEY]], [layout.jevSecretsFile, [JEV_KEY]], [layout.gmailSecretsFile, GMAIL_KEYS], [layout.googleSecretsFile, GOOGLE_KEYS]];
  for (const [file, keys] of optional) {
    const { values } = readEnvFile(file);
    for (const key of keys) {
      if (values.get(key)) pairs.add(layout.backend.envFile, key, values.get(key), layout.backend.exampleFile);
      else out(`- ${key} is missing or empty in ${file}; ${displayPath(layout, layout.backend.envFile)} was left unchanged for it.`);
    }
  }
  write(layout, pairs.updates, out);

  // The Reverb pair: backend/.env holds the key (it is not in the secrets file), and each
  // frontend must send the same one. It goes into the file that sets it now, else .env.local.
  const reverbKey = readEnvFile(layout.backend.envFile).values.get('REVERB_APP_KEY');
  if (reverbKey) {
    const frontends = collect();
    for (const app of Object.values(layout.apps)) {
      const sent = viteReverbKey(app, {});
      if (sent.value !== reverbKey) frontends.add(sent.file ?? path.join(app.dir, '.env.local'), 'VITE_REVERB_APP_KEY', reverbKey);
    }
    write(layout, frontends.updates, out);
  }
  return status;
}

