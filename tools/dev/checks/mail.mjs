// Preflight: where the store's emails go (ADR 0054), and whether Gmail has what it needs.
import { readEnvFile } from '../env-file.mjs';
import { fail, ok } from '../findings.mjs';
import { displayPath, GMAIL_KEYS } from '../layout.mjs';

export function checkMail(layout, { env = process.env } = {}) {
  const file = readEnvFile(layout.backend.envFile);
  const envName = displayPath(layout, layout.backend.envFile);
  // The launcher's environment wins over backend/.env in Laravel.
  const setting = (key) => (env[key] ?? file.values.get(key) ?? '').trim();
  const mode = setting('MAIL_MAILER') || 'log';

  if (mode === 'log') return [ok('backend', 'emails are written to the local log; nothing is sent (MAIL_MAILER=log)')];
  if (mode !== 'gmail') {
    return [fail('backend', `MAIL_MAILER in ${envName} names a mode the store does not use`, `set MAIL_MAILER=log (sends nothing) or MAIL_MAILER=gmail in ${envName}`)];
  }
  const missing = GMAIL_KEYS.filter((key) => !setting(key));
  if (missing.length === 0) return [ok('backend', 'Gmail is on: the store sends real emails (MAIL_MAILER=gmail)')];
  return [fail('backend', `MAIL_MAILER=gmail, but ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing or empty in ${envName}`,
    `set ${missing.join(' and ')} in ${layout.gmailSecretsFile} and run npm run secrets:sync, or set MAIL_MAILER=log to send nothing`)];
}
