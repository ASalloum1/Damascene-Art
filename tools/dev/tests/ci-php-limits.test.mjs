import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from '../layout.mjs';

// CI's PHP servers are the E2E stacks', which start through the shared PHP part: it loads
// backend/php/uploads.ini and refuses lower limits (php-server.test.mjs), and nothing else
// may start the server (artisan-serve-sites.test.mjs). No other CI step receives uploads,
// so a copy of the limits in the workflow would only drift from uploads.ini.
test('CI keeps no copy of the upload limits of backend/php/uploads.ini', () => {
  const workflow = readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
  assert.doesNotMatch(workflow, /upload_max_filesize|post_max_size|PHP_INI_SCAN_DIR/);
});
