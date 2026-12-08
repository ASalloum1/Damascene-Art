import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from '../layout.mjs';
import { UPLOADS_INI_DIR } from '../php-server.mjs';

const workflow = readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');

function iniSettings(text) {
  return Object.fromEntries(
    text.split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith(';'))
      .map((line) => line.split('=').map((part) => part.trim())),
  );
}

test('CI loads backend/php/uploads.ini itself, so its upload limits have one source', () => {
  // The workflow-wide PHP_INI_SCAN_DIR, as the runner resolves it in this checkout.
  const scanDir = workflow.match(/^env:\n(?:\s+.*\n)*?\s+PHP_INI_SCAN_DIR:\s*['"]?([^'"\n]+)['"]?\n/m)?.[1];
  assert.ok(scanDir, 'ci.yml sets no workflow-wide PHP_INI_SCAN_DIR');
  const resolved = scanDir.replace('${{ github.workspace }}', REPO_ROOT);

  const script = "echo json_encode(['upload_max_filesize' => ini_get('upload_max_filesize'), 'post_max_size' => ini_get('post_max_size')]);";
  const result = spawnSync('php', ['-r', script], { env: { ...process.env, PHP_INI_SCAN_DIR: resolved }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const expected = iniSettings(readFileSync(path.join(UPLOADS_INI_DIR, 'uploads.ini'), 'utf8'));
  assert.deepEqual(JSON.parse(result.stdout), {
    upload_max_filesize: expected.upload_max_filesize,
    post_max_size: expected.post_max_size,
  });

  assert.doesNotMatch(workflow, /upload_max_filesize|post_max_size/, 'set the limits in backend/php/uploads.ini only');
});
