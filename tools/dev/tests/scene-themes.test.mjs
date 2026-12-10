import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { sceneThemes, THEMES_FILE } from '../scene-themes.mjs';

// The E2E stacks' scene-service stand-ins answer `GET /themes` with sceneThemes() (#230). The
// service's own answer is themes.py's list_themes(); the file is run, not imported, so Python
// writes no bytecode into the checkout.
const LIST_THEMES = [
  'import json, sys',
  'namespace = {}',
  'exec(open(sys.argv[1], encoding="utf-8").read(), namespace)',
  'print(json.dumps(namespace["list_themes"](), ensure_ascii=False))',
].join('\n');

test('the stand-in themes are the scene service\'s own list, in its order', () => {
  const result = spawnSync('python3', ['-I', '-c', LIST_THEMES, THEMES_FILE], { encoding: 'utf8' });
  assert.equal(result.status, 0, `python3 could not list the service's themes: ${result.error?.message ?? result.stderr}`);
  const service = JSON.parse(result.stdout);
  assert.ok(service.length > 1);
  assert.deepEqual(sceneThemes(), service);
});

test('a theme entry the reader cannot read stops it instead of being left out', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'scene-themes-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'themes.py');
  writeFileSync(file, [
    '_SCENES = {',
    '    "readable": {',
    '        "name_en": "Readable",',
    '        "name_ar": "مقروء",',
    '        "scene": "...",',
    '    },',
    '    "reordered": {',
    '        "name_ar": "مقلوب",',
    '        "name_en": "Reordered",',
    '        "scene": "...",',
    '    },',
    '}',
    '',
  ].join('\n'));
  assert.throws(() => sceneThemes(file), /read 1 of 2 themes/);
});
