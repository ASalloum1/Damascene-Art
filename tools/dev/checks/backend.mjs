// Preflight: what Laravel needs from PHP and backend/.env to serve the app's uploads and
// image URLs.
import path from 'node:path';
import { readEnvFile } from '../env-file.mjs';
import { fail, ok, warn } from '../findings.mjs';
import { displayPath, PORTS } from '../layout.mjs';
import { checkUploadLimits, UPLOAD_REQUIREMENTS, UPLOADS_INI_DIR } from '../php-server.mjs';

export function checkUploads(layout) {
  const ini = displayPath(layout, path.join(UPLOADS_INI_DIR, 'uploads.ini'));
  try {
    const { problems } = checkUploadLimits();
    if (!problems.length) return [ok('backend', `PHP upload limits allow ${Object.values(UPLOAD_REQUIREMENTS).map((requirement) => requirement.reason).join(' and ')}`)];
    return problems.map((problem) => fail('backend', problem, `check ${ini}; the backend loads it through PHP_INI_SCAN_DIR`));
  } catch (error) {
    return [fail('backend', `could not read the PHP upload limits: ${error.message}`, 'install PHP 8.4 and make sure php is on PATH')];
  }
}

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
