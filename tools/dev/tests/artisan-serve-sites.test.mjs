import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
// tools/dev/php-server.mjs is the one place allowed to start `php artisan serve`.
const allowed = new Set(['tools/dev/php-server.mjs', 'tools/dev/tests/artisan-serve-sites.test.mjs']);
// `artisan serve` in a shell line, a JSON/YAML string, or an argument list such as ['artisan', 'serve'].
const launch = /\bartisan\s+serve\b|['"`]artisan['"`]\s*,\s*['"`]serve['"`]/;
const comment = /^\s*(\/\/|#|\*|\/\*|;|rem\b|::)/i;

test('only the shared PHP part starts `php artisan serve`', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    // Markdown explains the server to people; code and configuration start it.
    .filter((file) => !file.endsWith('.md') && !allowed.has(file));

  const sites = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(path.join(root, file), 'utf8');
    } catch {
      continue; // Deleted in the working tree, or not a regular file.
    }
    if (text.includes('\0')) continue; // Binary.
    text.split('\n').forEach((line, index) => {
      if (launch.test(line) && !comment.test(line)) sites.push(`${file}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(sites, [], 'start the backend through tools/dev/php-server.mjs instead');
});
