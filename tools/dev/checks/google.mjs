// Preflight: whether «الدخول عبر Google» shows on the site (ADR 0057), and whether Google can send a
// customer back to it. The site works without it, so nothing here stops the start.
import { readEnvFile } from '../env-file.mjs';
import { ok, warn } from '../findings.mjs';
import { displayPath, GOOGLE_KEYS, PORTS } from '../layout.mjs';

export function checkGoogle(layout, { env = process.env } = {}) {
  const file = readEnvFile(layout.backend.envFile);
  const envName = displayPath(layout, layout.backend.envFile);
  // The launcher's environment wins over backend/.env in Laravel.
  const setting = (key) => (env[key] ?? file.values.get(key) ?? '').trim();
  const missing = GOOGLE_KEYS.filter((key) => !setting(key));

  if (missing.length === GOOGLE_KEYS.length) {
    return [ok('backend', `the "Continue with Google" button is hidden: ${missing.join(' and ')} are not set in ${envName}`)];
  }
  if (missing.length) {
    return [warn('backend', `the "Continue with Google" button is hidden: ${missing.join(', ')} is missing or empty in ${envName}`,
      `set ${missing.join(' and ')} in ${layout.googleSecretsFile} and run npm run secrets:sync`)];
  }
  // Google returns only to the address registered with it, and the sign-in works only in the browser
  // that opened the site at that same address.
  const site = `http://localhost:${PORTS.customer}`;
  const name = setting('STOREFRONT_URL') ? 'STOREFRONT_URL' : 'APP_URL';
  if (setting(name).replace(/\/+$/, '') !== site) {
    return [warn('backend', `Google sign-in does not work here: ${name} in ${envName} is not ${site}, the address that npm run dev names`,
      `set ${name}=${site} in ${envName}, then restart npm run dev`)];
  }
  return [ok('backend', 'Google sign-in is set up: the "Continue with Google" button is on')];
}
