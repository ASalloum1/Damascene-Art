// #402, #403: the site's pictures are files in public/. A build is green without them, and the repository is
// public, so this checks both ways: every picture a page asks for is there, and nothing is there that no page asks for.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const site = path.resolve(import.meta.dirname, '..');
const files = (pattern) => globSync(pattern, { cwd: site, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
const pictures = files('public/**').map((file) => file.slice(`${site}/public`.length)).filter((file) => file !== '/RIGHTS.txt');
const source = ['src/**/*.{ts,tsx,css}', 'index.html', 'staff/login.html'].flatMap(files).map((file) => readFileSync(file, 'utf8')).join('\n');

// Names the code puts together from parts.
const both = (names) => names.flatMap((name) => [`light-${name}`, `dark-${name}`]);
const assembled = [
  ...['plain', 'dark'].flatMap((kind) => [48, 64].flatMap((size) => [1, 2, 3].map((x) => `/logo/${kind}-${size}@${x}x.png`))),
  ...['ar', 'en'].flatMap((lang) => both(['small', 'wide']).map((name) => `/map/branches-${lang}-${name}.webp`)),
  ...['mirror', 'mirror-data', 'mirror-shadow'].map((name) => `/mirror/${name}.webp`),
  ...['mosaic.json', 'points.bin', 'triangles.bin'].map((name) => `/mosaic-box/${name}`),
  ...[1, 2].map((cup) => `/tray/cup-${cup}.webp`),
];
const folders = [...new Set(pictures.map((file) => file.split('/')[1]))].join('|');
const written = [...source.matchAll(new RegExp(`/(?:${folders})/[\\w@.-]+\\.(?:webp|png|jpg|svg|mp4|json|bin)`, 'g'))].map(([file]) => file);
const asked = new Set([...written, ...assembled]);

test('every picture the site asks for is in public/', () => {
  assert.ok(written.length > 30, 'the source was read');
  assert.deepEqual([...asked].filter((file) => !pictures.includes(file)), []);
});

test('public/ holds no picture that no page uses', () => {
  assert.deepEqual(pictures.filter((file) => !asked.has(file)), []);
});

test('no picture is an original: each is at the size a page shows', () => {
  const large = pictures.filter((file) => !file.startsWith('/film/') && readFileSync(`${site}/public${file}`).length > 400 * 1024);
  assert.deepEqual(large, []);
});
