import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { UPLOADS_INI_DIR } from '../php-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function iniSettings(text) {
  return Object.fromEntries(
    text.split(/[\n,]/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith(';'))
      .map((line) => line.split('=').map((part) => part.trim())),
  );
}

test('every CI PHP setup uses the upload limits of backend/php/uploads.ini', () => {
  const expected = iniSettings(readFileSync(path.join(UPLOADS_INI_DIR, 'uploads.ini'), 'utf8'));
  const workflow = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  const steps = workflow.split(/\n\s*- uses: /).filter((step) => step.startsWith('shivammathur/setup-php'));
  assert.ok(steps.length > 0, 'expected setup-php steps in ci.yml');
  for (const step of steps) {
    const iniValues = step.match(/^\s*ini-values:\s*(.+)$/m)?.[1];
    assert.ok(iniValues, `a setup-php step has no ini-values:\n${step}`);
    const actual = iniSettings(iniValues.replace(/^['"]|['"]$/g, ''));
    assert.equal(actual.upload_max_filesize, expected.upload_max_filesize);
    assert.equal(actual.post_max_size, expected.post_max_size);
  }
});
