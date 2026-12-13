// Guards ADR 0037: the app shows Western digits 0-9 only, never Eastern Arabic
// (U+0660-0669) or Persian (U+06F0-06F9) ones, in every interface and language.
//
// This is a source scan, not a render. A digit a locale-aware call produces at
// runtime is caught by each app's formatter unit tests; here, the locale checks
// below only reject the tags that would produce one.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(frontend, '..');
const apps = ['customer-guest', 'Admin-panel', 'store-manager-dashboard'];
// Backend sources whose strings can reach a screen, an email or a PDF.
const backendDirs = ['app', 'lang', 'resources', 'routes', path.join('database', 'seeders')];

const TEXT_FILE = /\.(css|html|jsx?|mjs|json|php|tsx?)$/;
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'fixtures', 'vendor']);
const EASTERN_DIGIT = /[٠-٩۰-۹]/;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (TEXT_FILE.test(entry.name) && !entry.name.endsWith('.test.mjs')) out.push(full);
  }
  return out;
}

const sourceFiles = [
  ...apps.flatMap((app) => [
    ...walk(path.join(frontend, app, 'src')),
    path.join(frontend, app, 'index.html'),
  ]),
  ...walk(path.join(frontend, 'shared')),
  ...backendDirs.flatMap((dir) => walk(path.join(repo, 'backend', dir))),
];

function offendingLines(pattern) {
  return sourceFiles.flatMap((file) => readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, index) => (pattern.test(line) ? [`${path.relative(repo, file)}:${index + 1}`] : [])));
}

test('the guard scans every app, the shared modules and the backend', () => {
  for (const part of [...apps.map((app) => `frontend/${app}/src/`), 'frontend/shared/', 'backend/app/']) {
    assert.ok(sourceFiles.some((file) => path.relative(repo, file).startsWith(part)), `no files found under ${part}`);
  }
});

test('no source contains an Eastern Arabic or Persian digit', () => {
  assert.deepEqual(offendingLines(EASTERN_DIGIT), []);
});

test('no locale tag asks for the Eastern Arabic numbering system', () => {
  assert.deepEqual(offendingLines(/nu-(arab|arabext)\b|numberingSystem:\s*['"](arab|arabext)['"]/), []);
});

test('every region-tagged Arabic locale pins Western digits with -u-nu-latn', () => {
  // A bare 'ar-SY' or 'ar-EG' defaults to Eastern Arabic digits in current ICU/CLDR.
  assert.deepEqual(offendingLines(/['"`]ar-[A-Za-z]{2}(?!-u-nu-latn)[^'"`]*['"`]/), []);
});

test('no Intl or toLocale* call takes a bare Arabic tag', () => {
  // Bare 'ar' prints 0-9 in Node 24's ICU, but its default numbering system is engine dependent.
  assert.deepEqual(offendingLines(/(toLocale\w*String|Intl\.\w+)\(\s*['"]ar['"]/), []);
});
