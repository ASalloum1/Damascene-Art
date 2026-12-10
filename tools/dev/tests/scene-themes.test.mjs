import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { sceneThemes, THEMES_FILE } from '../scene-themes.mjs';

// The E2E stacks' scene-service stand-ins answer `GET /themes` with sceneThemes() (#230). The
// service's own answer is themes.py's list_themes(), read here by exec'ing the file without the
// service's package. `-B` keeps Python from writing .pyc files (`python3 --help`).
const LIST_THEMES = [
  'import json, sys',
  'namespace = {}',
  'exec(open(sys.argv[1], encoding="utf-8").read(), namespace)',
  'print(json.dumps(namespace["list_themes"](), ensure_ascii=False))',
].join('\n');

test('the stand-in themes are the scene service\'s own list, in its order', () => {
  const result = spawnSync('python3', ['-I', '-B', '-c', LIST_THEMES, THEMES_FILE], { encoding: 'utf8' });
  assert.equal(result.status, 0, `python3 could not list the service's themes: ${result.error?.message ?? result.stderr}`);
  const service = JSON.parse(result.stdout);
  assert.ok(service.length > 1);
  assert.deepEqual(sceneThemes(), service);
});

/** Writes a themes.py whose _SCENES holds `entries` and returns its path. */
function themesFile(t, entries) {
  const directory = mkdtempSync(path.join(tmpdir(), 'scene-themes-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'themes.py');
  writeFileSync(file, ['_SCENES = {', ...entries.flat(), '}', ''].join('\n'));
  return file;
}

const READABLE = ['    "readable": {', '        "name_en": "Readable",', '        "name_ar": "مقروء",', '        "scene": "...",', '    },'];

test('a theme entry the reader cannot read stops it instead of being left out', (t) => {
  const reordered = ['    "reordered": {', '        "name_ar": "مقلوب",', '        "name_en": "Reordered",', '        "scene": "...",', '    },'];
  assert.throws(() => sceneThemes(themesFile(t, [READABLE, reordered])), /read 1 of 2 themes/);
});

test('a theme keyed outside the expected id pattern stops the reader too', (t) => {
  const oddKey = ['    "Old-Wall": {', '        "name_en": "Old Wall",', '        "name_ar": "جدار قديم",', '        "scene": "...",', '    },'];
  assert.throws(() => sceneThemes(themesFile(t, [READABLE, oddKey])), /read 1 of 2 themes/);
});
