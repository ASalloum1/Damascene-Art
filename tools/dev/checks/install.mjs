// Preflight: the dependencies of the backend and each frontend are installed, including the
// store-manager dashboard's ZXing patch.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fail, ok } from '../findings.mjs';
import { displayPath } from '../layout.mjs';

export function checkInstalled(layout) {
  const findings = [];
  if (!existsSync(path.join(layout.backend.dir, 'vendor', 'autoload.php'))) {
    findings.push(fail('backend', 'backend/vendor is missing', 'cd backend && composer install'));
  }
  for (const app of Object.values(layout.apps)) {
    const where = displayPath(layout, app.dir);
    if (existsSync(path.join(app.dir, 'node_modules'))) findings.push(ok(app.name, `${where}/node_modules is installed`));
    else findings.push(fail(app.name, `${where}/node_modules is missing`, `cd ${where} && npm ci`));
  }
  // The store-manager dashboard's QR scanner needs its patched ZXing (applied by npm postinstall).
  const store = layout.apps.store.dir;
  if (existsSync(path.join(store, 'node_modules'))) {
    const verify = spawnSync(process.execPath, ['scripts/apply-zxing-patch.mjs', '--verify'], { cwd: store, encoding: 'utf8' });
    const where = displayPath(layout, store);
    if (verify.status === 0) findings.push(ok('store', `${where} has its ZXing patch`));
    else findings.push(fail('store', `${where} is missing its ZXing patch (apply-zxing-patch.mjs --verify: ${(verify.stderr || verify.error?.message || '').trim().split('\n').at(-1)})`, `cd ${where} && npm ci (its postinstall applies the patch; see patches/README.md)`));
  }
  return findings;
}
