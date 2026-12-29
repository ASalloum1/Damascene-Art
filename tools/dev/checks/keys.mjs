// Preflight: the keys each part needs are set, are not template placeholders, and match
// across each shared pair (Laravel and an AI service, Reverb and each frontend).
import path from 'node:path';
import { readEnvFile } from '../env-file.mjs';
import { fail, ok } from '../findings.mjs';
import { displayPath, KEY_PAIRS } from '../layout.mjs';

// Values copied from a template rather than set: "change-me-shared-secret",
// "your-google-ai-studio-key-here", "REPLACE_ME" and the like.
const PLACEHOLDER = /^(change[-_ ]?me.*|your[-_ ].*|.*replace[-_]?me.*|<.*>|x{3,}|todo|placeholder)$/i;

// The frontends fall back to this key when VITE_REVERB_APP_KEY is unset
// (shared/createStaffEchoLifecycle.mjs and customer-guest/src/lib/realtime-connection.ts).
export const FRONTEND_DEFAULT_REVERB_KEY = 'damascene-local-key';

// The files Vite reads in development mode, later ones winning.
const VITE_DEV_ENV_FILES = ['.env', '.env.local', '.env.development', '.env.development.local'];

// The Reverb key a frontend sends, where it comes from, and the env file that sets it (if any).
export function viteReverbKey(app, env) {
  if (env.VITE_REVERB_APP_KEY) return { value: env.VITE_REVERB_APP_KEY, source: 'the VITE_REVERB_APP_KEY environment variable' };
  let found = null;
  for (const name of VITE_DEV_ENV_FILES) {
    const file = path.join(app.dir, name);
    const value = readEnvFile(file).values.get('VITE_REVERB_APP_KEY');
    if (value !== undefined) found = { value, file };
  }
  if (found?.value) return { value: found.value, source: `VITE_REVERB_APP_KEY in ${found.file}`, file: found.file };
  return { value: FRONTEND_DEFAULT_REVERB_KEY, source: `VITE_REVERB_APP_KEY of ${app.dir} (unset, so the built-in default key)`, file: found?.file ?? null };
}

function requireValue(findings, layout, { part, file, values, key, fix }) {
  const value = values.get(key);
  if (!value) {
    findings.push(fail(part, `${key} is missing or empty in ${displayPath(layout, file)}`, fix));
    return null;
  }
  if (PLACEHOLDER.test(value)) {
    findings.push(fail(part, `${key} in ${displayPath(layout, file)} is still the template placeholder`, fix));
    return null;
  }
  return value;
}

export function checkKeys(layout, { ai = true, env = process.env } = {}) {
  const findings = [];
  const backendFile = layout.backend.envFile;
  const backend = readEnvFile(backendFile);
  const backendName = displayPath(layout, backendFile);
  if (!backend.exists) {
    findings.push(fail('backend', `${backendName} not found`,
      `cp ${displayPath(layout, layout.backend.exampleFile)} ${backendName} && (cd ${displayPath(layout, layout.backend.dir)} && php artisan key:generate)`));
  } else {
    requireValue(findings, layout, { part: 'backend', file: backendFile, values: backend.values, key: 'APP_KEY', fix: `(cd ${displayPath(layout, layout.backend.dir)} && php artisan key:generate)` });
    for (const key of ['REVERB_APP_ID', 'REVERB_APP_SECRET']) {
      requireValue(findings, layout, { part: 'reverb', file: backendFile, values: backend.values, key, fix: `copy ${key} from ${displayPath(layout, layout.backend.exampleFile)}` });
    }
    const reverbKey = requireValue(findings, layout, { part: 'reverb', file: backendFile, values: backend.values, key: 'REVERB_APP_KEY', fix: `copy REVERB_APP_KEY from ${displayPath(layout, layout.backend.exampleFile)}` });
    if (reverbKey) {
      let matching = 0;
      for (const app of Object.values(layout.apps)) {
        const sent = viteReverbKey(app, env);
        if (sent.value === reverbKey) {
          matching++;
          continue;
        }
        findings.push(fail(app.key, `REVERB_APP_KEY in ${backendName} does not match ${sent.source.replace(app.dir, displayPath(layout, app.dir))}`,
          'npm run secrets:sync (copies it from backend/.env into each frontend)'));
      }
      if (matching === Object.keys(layout.apps).length) findings.push(ok('reverb', `REVERB_APP_KEY matches VITE_REVERB_APP_KEY of every app`));
    }
  }
  if (!ai) return findings.length ? findings : [ok('backend', `${backendName} has the required keys`)];

  for (const pair of KEY_PAIRS) {
    const service = layout.services[pair.service];
    const serviceFile = readEnvFile(service.envFile);
    const serviceName = displayPath(layout, service.envFile);
    const fix = 'npm run secrets:sync';
    if (!serviceFile.exists) {
      findings.push(fail(service.name, `${serviceName} not found`, `${fix} (creates it from .env.example), or start with --no-ai`));
      continue;
    }
    const serviceValue = requireValue(findings, layout, { part: service.name, file: service.envFile, values: serviceFile.values, key: pair.serviceKey, fix });
    if (!backend.exists) continue;
    const laravelValue = requireValue(findings, layout, { part: service.name, file: backendFile, values: backend.values, key: pair.laravelKey, fix });
    if (!serviceValue || !laravelValue) continue;
    if (serviceValue === laravelValue) {
      findings.push(ok(service.name, `${pair.laravelKey} in ${backendName} matches ${pair.serviceKey} in ${serviceName}`));
    } else {
      findings.push(fail(service.name, `${pair.laravelKey} in ${backendName} does not match ${pair.serviceKey} in ${serviceName}`, fix));
    }
  }

  // Provider keys that only the services use. Their canonical copy is GEMINI_API_KEY in
  // the secrets file; secrets:sync leaves them to be set by hand.
  const providerKeys = [
    { service: layout.services.chatbot, key: 'LLM_API_KEY' },
    { service: layout.services.scene, key: 'GEMINI_API_KEY' },
  ];
  for (const { service, key } of providerKeys) {
    const file = readEnvFile(service.envFile);
    if (!file.exists) continue;
    const fix = `set ${key} in ${displayPath(layout, service.envFile)} to the Gemini API key (GEMINI_API_KEY in ${layout.secretsFile}), or start with --no-ai`;
    if (requireValue(findings, layout, { part: service.name, file: service.envFile, values: file.values, key, fix })) {
      findings.push(ok(service.name, `${key} is set in ${displayPath(layout, service.envFile)}`));
    }
  }
  return findings;
}
