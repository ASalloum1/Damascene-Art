// Preflight checks for `npm run dev` and `npm run doctor`. Each returns findings:
//   { level: 'ok' | 'warn' | 'fail', part, message, fix }
// `dev` refuses to start on any 'fail' and prints 'warn' findings; `doctor` exits non-zero
// on either. Messages name keys and files, never a key's value.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnvFile } from './env-file.mjs';
import { displayPath, KEY_PAIRS, PORTS } from './layout.mjs';

export const ok = (part, message) => ({ level: 'ok', part, message });
export const warn = (part, message, fix) => ({ level: 'warn', part, message, fix });
export const fail = (part, message, fix) => ({ level: 'fail', part, message, fix });

const ICONS = { ok: '✓', warn: '!', fail: '✗' };

export function formatFindings(findings, out = console.log) {
  for (const finding of findings) {
    out(`${ICONS[finding.level]} ${finding.message}`);
    if (finding.level !== 'ok' && finding.fix) out(`  fix: ${finding.fix}`);
  }
}

export const hasFailure = (findings) => findings.some((finding) => finding.level === 'fail');
export const hasProblem = (findings) => findings.some((finding) => finding.level !== 'ok');

// ---------------------------------------------------------------------------- ports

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

// ---------------------------------------------------------------- AI service environments

const HELPERS_DIR = path.dirname(fileURLToPath(import.meta.url));

function runPythonHelper(python, script, args, cwd) {
  const result = spawnSync(python, ['-I', path.join(HELPERS_DIR, script), ...args], { cwd, encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    throw new Error(`${script}: ${result.error?.message ?? (result.stderr.trim().split('\n').at(-1) || `exit code ${result.status}`)}`);
  }
  return JSON.parse(result.stdout);
}

function installCommand(layout, service) {
  const extra = service.extraIndexUrl ? ` --extra-index-url ${service.extraIndexUrl}` : '';
  return `cd ${displayPath(layout, service.dir)} && .venv/bin/pip install -r requirements.txt${extra}`;
}

export function checkPythonEnvironments(layout, services) {
  const findings = [];
  for (const service of services) {
    const venv = displayPath(layout, path.join(service.dir, '.venv'));
    const install = installCommand(layout, service);
    if (!existsSync(service.python)) {
      findings.push(fail(service.name, `${venv} is missing`,
        `cd ${displayPath(layout, service.dir)} && python3.12 -m venv .venv && ${install.replace(/^cd [^&]+&& /, '')}, or start with --no-ai`));
      continue;
    }
    let report;
    try {
      report = runPythonHelper(service.python, 'check_requirements.py', [service.requirementsFile], service.dir);
    } catch (error) {
      findings.push(fail(service.name, `${venv} could not check its requirements: ${error.message}`, `recreate ${venv}, then ${install}`));
      continue;
    }
    const lacking = [
      ...report.missing.map((dist) => `${dist} (not installed)`),
      ...report.mismatched.map(({ name, installed, required }) => `${name} ${installed} (needs ${required})`),
      ...report.unreadable.map(({ name, required }) => `${name} ${required} (a specifier this check cannot read)`),
    ];
    if (lacking.length) {
      findings.push(fail(service.name, `${venv} lacks requirements: ${lacking.join(', ')}`, `${install}, or start with --no-ai`));
    } else {
      findings.push(ok(service.name, `${venv} has every requirement (Python ${report.python})`));
    }
  }
  return findings;
}

// The defaults app/config.py gives each setting, read from its source (settings_defaults.py).
function codeDefaults(service) {
  return runPythonHelper('python3', 'settings_defaults.py', [service.configFile], service.dir);
}

// A setting as the service resolves it: its .env value, else the code default; paths
// relative to the service folder.
function serviceSetting(service, key) {
  const fromEnv = readEnvFile(service.envFile).values.get(key);
  return fromEnv || codeDefaults(service)[key];
}

function servicePath(service, key) {
  const value = serviceSetting(service, key);
  return value ? path.resolve(service.dir, value) : null;
}

// Settings that are not about the deployment (models, levels, limits) and have a default
// in the service's code. Secrets, paths, hosts, ports and URLs are expected to differ.
const DEPLOYMENT_SETTING = /(KEY|SECRET|TOKEN|PASSWORD|PATH|DIR|HOST|PORT|URL|ORIGINS)$/i;

function sameSetting(envValue, codeValue) {
  if (typeof codeValue === 'boolean') return ['true', '1', 'yes', 'on'].includes(envValue.trim().toLowerCase()) === codeValue;
  const asNumber = Number(envValue);
  if (envValue.trim() !== '' && !Number.isNaN(asNumber) && !Number.isNaN(Number(codeValue))) return asNumber === Number(codeValue);
  return envValue.trim().toLowerCase() === String(codeValue).trim().toLowerCase();
}

export function checkSettingsDrift(layout, services) {
  const findings = [];
  for (const service of services) {
    const envName = displayPath(layout, service.envFile);
    const env = readEnvFile(service.envFile);
    if (!env.exists) continue;
    let defaults;
    try {
      defaults = codeDefaults(service);
    } catch (error) {
      findings.push(warn(service.name, `could not read the code defaults of ${service.name}: ${error.message}`, 'install python3'));
      continue;
    }
    const byUpperName = new Map(Object.entries(defaults).map(([key, value]) => [key.toUpperCase(), value]));
    let drifted = 0;
    for (const [key, value] of env.values) {
      const codeValue = byUpperName.get(key.toUpperCase());
      if (codeValue === undefined || codeValue === null || codeValue === '' || DEPLOYMENT_SETTING.test(key)) continue;
      if (sameSetting(value, codeValue)) continue;
      drifted++;
      findings.push(warn(service.name, `${key} in ${envName} overrides the code default (${codeValue})`,
        `remove the ${key} line from ${envName} unless the service needs a different value`));
    }
    if (!drifted) findings.push(ok(service.name, `${envName} keeps the code defaults for models and limits`));
  }
  return findings;
}

// ---------------------------------------------------------------------------- indexes

function mtime(file) {
  return statSync(file).mtimeMs;
}

function checkChatbotIndex(layout, service) {
  const build = `cd ${displayPath(layout, service.dir)} && ${service.rebuildIndex}`;
  const index = path.join(servicePath(service, 'CHROMA_DB_PATH'), 'chroma.sqlite3');
  const source = servicePath(service, 'KB_FILE_PATH');
  if (!existsSync(source)) return fail(service.name, `chatbot knowledge base ${displayPath(layout, source)} not found`, `restore it with git, or set KB_FILE_PATH in ${displayPath(layout, service.envFile)}`);
  if (!existsSync(index)) return warn(service.name, `chatbot index (${displayPath(layout, index)}) is not built`, build);
  if (mtime(index) < mtime(source)) {
    return warn(service.name, `chatbot index (${displayPath(layout, index)}) is older than ${displayPath(layout, source)}`, build);
  }
  return ok(service.name, `chatbot index is newer than ${displayPath(layout, source)}`);
}

function checkVisualSearchIndex(layout, service, gallery) {
  const manifest = path.join(path.dirname(servicePath(service, 'FAISS_INDEX_PATH')), 'current.json');
  const sync = `with the app running: cd ${displayPath(layout, layout.backend.dir)} && php artisan product-images:sync-visual-search --limit=1000 (repeat until nothing is pending)`;
  if (gallery && gallery.productImages === 0) return ok(service.name, 'visual-search index: the gallery has no images to index');
  if (!existsSync(manifest)) {
    return warn(service.name, `visual-search index (${displayPath(layout, manifest)}) is not built`, sync);
  }
  if (!gallery) return warn(service.name, 'visual-search index: could not read the gallery from the database to compare', 'run npm run doctor again once the database is ready');
  if (gallery.pendingChanges > 0) {
    return warn(service.name, `visual-search index is behind: ${gallery.pendingChanges} gallery change(s) are waiting in Laravel`, sync);
  }
  return ok(service.name, 'visual-search index has every gallery change');
}

// `gallery` is { productImages, pendingChanges } from the Laravel database (readGallery), or
// null when the database cannot be read yet.
const INDEX_CHECKS = { chatbot: checkChatbotIndex, visualSearch: checkVisualSearchIndex };

export function checkIndexes(layout, { services, gallery = null }) {
  return services.filter((service) => INDEX_CHECKS[service.key]).map((service) => INDEX_CHECKS[service.key](layout, service, gallery));
}

// ---------------------------------------------------------------------------- keys

// Values copied from a template rather than set: "change-me-shared-secret",
// "your-google-ai-studio-key-here", "REPLACE_ME" and the like.
const PLACEHOLDER = /^(change[-_ ]?me.*|your[-_ ].*|.*replace[-_]?me.*|<.*>|x{3,}|todo|placeholder)$/i;

// The frontends fall back to this key when VITE_REVERB_APP_KEY is unset
// (shared/createStaffEchoLifecycle.mjs and customer-guest/src/utils/customerEcho.js).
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

// ---------------------------------------------------------------------------- app URL

// Laravel builds image and link URLs from APP_URL. The customer site is on 5173 in both
// modes and every dev server there proxies /storage to Laravel, so APP_URL must point at it.
export function checkAppUrl(layout) {
  const envName = displayPath(layout, layout.backend.envFile);
  const env = readEnvFile(layout.backend.envFile);
  if (!env.exists) return []; // checkKeys reports the missing file.
  const value = env.values.get('APP_URL') ?? '';
  const expected = `http://localhost:${PORTS.customer}`;
  let url = null;
  try {
    url = new URL(value);
  } catch {
    // Reported below.
  }
  if (url && ['localhost', '127.0.0.1'].includes(url.hostname) && Number(url.port) === PORTS.customer) {
    return [ok('backend', `APP_URL in ${envName} points at the customer site`)];
  }
  return [warn('backend', `APP_URL in ${envName} does not point at the customer site (${expected}); image and link URLs would lead where npm run dev serves nothing`,
    `set APP_URL=${expected} in ${envName}, then restart npm run dev`)];
}
