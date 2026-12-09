// Preflight: each AI service's .venv has its requirements, and its .env keeps the model and
// limit defaults of its code.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnvFile } from '../env-file.mjs';
import { fail, ok, warn } from '../findings.mjs';
import { displayPath } from '../layout.mjs';

// The Python helpers sit in tools/dev, next to this folder.
const HELPERS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
export function codeDefaults(service) {
  return runPythonHelper('python3', 'settings_defaults.py', [service.configFile], service.dir);
}

// A setting as the service resolves it: its .env value, else the code default; paths
// relative to the service folder.
function serviceSetting(service, key) {
  const fromEnv = readEnvFile(service.envFile).values.get(key);
  return fromEnv || codeDefaults(service)[key];
}

export function servicePath(service, key) {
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
