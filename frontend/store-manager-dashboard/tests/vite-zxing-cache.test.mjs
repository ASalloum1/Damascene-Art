import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { resolveConfig } from 'vite';

const appRoot = fileURLToPath(new URL('..', import.meta.url));
const patchPath = fileURLToPath(new URL('../patches/zxing-library-0.23.0.patch', import.meta.url));

// #184: Vite keys its prebundle cache on the lockfile and config, not on patched
// node_modules content. The config must carry the patch hash in an option Vite
// hashes (optimizeDeps.rolldownOptions), so a patch change re-optimises ZXing.
test('the dependency optimizer config carries the ZXing patch hash', async () => {
  const config = await resolveConfig({ root: appRoot }, 'serve', 'development');
  const expected = createHash('sha256').update(readFileSync(patchPath)).digest('hex');

  assert.ok(config.optimizeDeps.include.includes('@zxing/browser'));
  assert.equal(
    config.optimizeDeps.rolldownOptions?.transform?.define?.__DAMASCENE_ZXING_PATCH_SHA256__,
    JSON.stringify(expected),
  );
});
