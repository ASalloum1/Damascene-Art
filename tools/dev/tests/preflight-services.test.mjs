import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, symlinkSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { checkIndexes } from '../checks/indexes.mjs';
import { checkPythonEnvironments, checkSettingsDrift } from '../checks/python.mjs';
import { formatFindings } from '../findings.mjs';
import { collector, makeFixture, write } from './fixture.mjs';

const systemPython = execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim();
// A distribution the fixture's interpreter (the system Python) has installed, and its version.
const [installedName, installedVersion] = execFileSync('python3', ['-I', '-c',
  'import importlib.metadata as m; d = min(m.distributions(), key=lambda d: d.metadata["Name"].lower()); print(d.metadata["Name"], d.version)',
], { encoding: 'utf8' }).trim().split(' ');

function withVenv(root, folder) {
  const bin = path.join(root, 'ai-services', folder, '.venv', 'bin');
  mkdirSync(bin, { recursive: true });
  symlinkSync(systemPython, path.join(bin, 'python'));
}

function text(findings) {
  const out = collector();
  formatFindings(findings, out);
  return out.text();
}

const problems = (findings) => findings.filter((finding) => finding.level !== 'ok');

// ------------------------------------------------------------------ Python environments

test('a missing .venv names the service and how to create it', () => {
  const { layout } = makeFixture({ 'ai-services/scene-generation/requirements.txt': 'fastapi==0.115.0\n' });

  const findings = checkPythonEnvironments(layout, [layout.services.scene]);

  assert.equal(findings[0].level, 'fail');
  assert.match(text(findings), /ai-services\/scene-generation\/\.venv.*missing/);
  assert.match(text(findings), /python3\.12 -m venv \.venv/);
  assert.match(text(findings), /pip install -r requirements\.txt/);
});

test('requirements the .venv lacks are listed by name', () => {
  const { layout, root } = makeFixture({
    'ai-services/scene-generation/requirements.txt': `# deps\ndamascene-not-installed-package==1.0\n${installedName}>=${installedVersion}\n`,
  });
  withVenv(root, 'scene-generation');

  const findings = checkPythonEnvironments(layout, [layout.services.scene]);

  assert.equal(findings[0].level, 'fail');
  assert.match(text(findings), /lacks requirements: damascene-not-installed-package \(not installed\)$/m);
  assert.ok(!text(findings).includes(installedName), `${installedName} is installed at the required version`);
});

test('a requirements file that includes another is checked through both, and an index line is no package', () => {
  const { layout, root } = makeFixture({
    'ai-services/mosaic-restore/requirements.txt': '-r requirements-api.txt\n--extra-index-url https://packages.example/cpu\ndamascene-not-installed-engine==1.0\n',
    'ai-services/mosaic-restore/requirements-api.txt': 'damascene-not-installed-api==2.0\n',
  });
  withVenv(root, 'mosaic-restore');

  const findings = checkPythonEnvironments(layout, [layout.services.mosaic]);

  assert.match(text(findings), /lacks requirements: damascene-not-installed-api \(not installed\), damascene-not-installed-engine \(not installed\)$/m);
});

test('a specifier the check cannot read is reported, not passed over', () => {
  const { layout, root } = makeFixture({ 'ai-services/scene-generation/requirements.txt': 'pip~=1.0\n' });
  withVenv(root, 'scene-generation');

  const findings = checkPythonEnvironments(layout, [layout.services.scene]);

  assert.equal(findings[0].level, 'fail');
  assert.match(text(findings), /pip ~=1\.0 \(a specifier this check cannot read\)/);
});

test('a .venv with every requirement passes', () => {
  const { layout, root } = makeFixture({ 'ai-services/scene-generation/requirements.txt': '# nothing to install\n' });
  withVenv(root, 'scene-generation');

  assert.deepEqual(problems(checkPythonEnvironments(layout, [layout.services.scene])), []);
});

// ------------------------------------------------------------------ indexes

const chatbotConfig = [
  'import os',
  'class Settings:',
  '    CHROMA_DB_PATH: str = os.getenv("CHROMA_DB_PATH", "./chroma_db")',
  '    KB_FILE_PATH: str = os.getenv("KB_FILE_PATH", "./damascene_knowledge_base.json")',
  '',
].join('\n');

function chatbotFixture() {
  return makeFixture({
    'ai-services/damascene-chatbot/app/config.py': chatbotConfig,
    'ai-services/damascene-chatbot/damascene_knowledge_base.json': '[]',
  });
}

function setTimes(file, seconds) {
  utimesSync(file, seconds, seconds);
}

test('an unbuilt chatbot index is reported with the exact build command', () => {
  const { layout } = chatbotFixture();

  const findings = checkIndexes(layout, { services: [layout.services.chatbot] });

  assert.equal(problems(findings)[0].level, 'warn');
  assert.match(text(findings), /chatbot index .*not built/);
  assert.match(text(findings), /cd ai-services\/damascene-chatbot && \.venv\/bin\/python scripts\/ingest\.py --force/);
});

test('a chatbot index older than its knowledge base is stale', () => {
  const { layout, root } = chatbotFixture();
  write(root, 'ai-services/damascene-chatbot/chroma_db/chroma.sqlite3', 'x');
  setTimes(path.join(root, 'ai-services/damascene-chatbot/chroma_db/chroma.sqlite3'), 1_000);
  setTimes(path.join(root, 'ai-services/damascene-chatbot/damascene_knowledge_base.json'), 2_000);

  const findings = checkIndexes(layout, { services: [layout.services.chatbot] });

  assert.match(text(findings), /older than .*damascene_knowledge_base\.json/);
  assert.match(text(findings), /ingest\.py --force/);
});

test('a chatbot index newer than its knowledge base passes, wherever CHROMA_DB_PATH points', () => {
  const { layout, root } = chatbotFixture();
  write(root, 'ai-services/damascene-chatbot/.env', `CHROMA_DB_PATH=${path.join(root, 'elsewhere/chroma')}\n`);
  write(root, 'elsewhere/chroma/chroma.sqlite3', 'x');
  setTimes(path.join(root, 'ai-services/damascene-chatbot/damascene_knowledge_base.json'), 1_000);
  setTimes(path.join(root, 'elsewhere/chroma/chroma.sqlite3'), 2_000);

  assert.deepEqual(problems(checkIndexes(layout, { services: [layout.services.chatbot] })), []);
});

const visualSearchConfig = [
  'from pathlib import Path',
  'BASE_DIR = Path(__file__).resolve().parent.parent',
  'class Settings(BaseSettings):',
  '    faiss_index_path: Path = BASE_DIR / "data" / "faiss_index" / "products.faiss"',
  '',
].join('\n');

function writeVisualSearchIndex(root, actions, { withIndex = true } = {}) {
  const folder = 'ai-services/visual-search/data/faiss_index';
  if (withIndex) write(root, `${folder}/products.faiss.1`, 'index');
  write(root, `${folder}/current.json`, JSON.stringify({ format_version: 1, index_file: 'products.faiss.1', revision_file: 'products.1.revisions.json' }));
  write(root, `${folder}/products.1.revisions.json`, JSON.stringify(Object.fromEntries(Object.entries(actions).map(([id, action]) => [id, { revision: 1, action }]))));
}

test('visual search is stale while Laravel has gallery changes waiting for it', () => {
  const { layout, root } = makeFixture({ 'ai-services/visual-search/app/config.py': visualSearchConfig });
  write(root, 'ai-services/visual-search/data/faiss_index/current.json', '{}');

  const findings = checkIndexes(layout, {
    services: [layout.services.visualSearch],
    gallery: { productImages: 12, pendingChanges: 3 },
  });

  assert.equal(problems(findings)[0].level, 'warn');
  assert.match(text(findings), /3 gallery change/);
  assert.match(text(findings), /php artisan product-images:sync-visual-search --limit=1000/);
});

test('visual search without a snapshot is not built when the gallery has images', () => {
  const { layout } = makeFixture({ 'ai-services/visual-search/app/config.py': visualSearchConfig });

  const findings = checkIndexes(layout, {
    services: [layout.services.visualSearch],
    gallery: { productImages: 12, pendingChanges: 0 },
  });

  assert.match(text(findings), /visual-search index .*not built/);
});

test('visual search with a snapshot and no waiting changes passes', () => {
  const { layout, root } = makeFixture({ 'ai-services/visual-search/app/config.py': visualSearchConfig });
  writeVisualSearchIndex(root, { 1: 'upsert', 2: 'upsert', 3: 'delete' });

  const findings = checkIndexes(layout, {
    services: [layout.services.visualSearch],
    gallery: { productImages: 2, imageIds: [1, 2], pendingChanges: 0 },
  });

  assert.deepEqual(problems(findings), []);
});

test('a revision list alone cannot replace a missing photo index', () => {
  const { layout, root } = makeFixture({ 'ai-services/visual-search/app/config.py': visualSearchConfig });
  writeVisualSearchIndex(root, { 1: 'upsert' }, { withIndex: false });
  const findings = checkIndexes(layout, {
    services: [layout.services.visualSearch],
    gallery: { productImages: 1, imageIds: [1], pendingChanges: 0 },
  });

  assert.match(text(findings), /visual-search index .*could not be read/);
});

test('a leftover photo of another gallery cannot stand in for a missing one', () => {
  const { layout, root } = makeFixture({ 'ai-services/visual-search/app/config.py': visualSearchConfig });
  writeVisualSearchIndex(root, { 1: 'upsert', 2: 'delete', 3: 'upsert' });
  const findings = checkIndexes(layout, {
    services: [layout.services.visualSearch],
    gallery: { productImages: 2, imageIds: [1, 2], pendingChanges: 0 },
  });

  assert.match(text(findings), /visual-search index lacks 1 photo/);
});

test('a visual-search index that lacks photos of the gallery is reported, though nothing waits in Laravel', () => {
  const { layout, root } = makeFixture({ 'ai-services/visual-search/app/config.py': visualSearchConfig });
  writeVisualSearchIndex(root, { 1: 'upsert', 2: 'delete' });

  const findings = checkIndexes(layout, {
    services: [layout.services.visualSearch],
    gallery: { productImages: 12, imageIds: Array.from({ length: 12 }, (_, i) => i + 1), pendingChanges: 0 },
  });

  assert.equal(problems(findings)[0].level, 'warn');
  assert.match(text(findings), /visual-search index lacks 11 photo/);
  assert.match(text(findings), /php artisan product-images:sync-visual-search --limit=1000/);
});

// ------------------------------------------------------------------ stale settings

const sceneConfig = [
  'from pydantic import Field',
  'from pydantic_settings import BaseSettings',
  'class Settings(BaseSettings):',
  '    GEMINI_API_KEY: str',
  '    GEMINI_MODEL: str = "gemini-new-image"',
  '    MAX_IMAGE_BYTES: int = 10 * 1024 * 1024',
  '    SCENE_PORT: int = 18003',
  '    min_score: float = Field(0.45, ge=-1.0, validation_alias="VISUAL_SEARCH_MIN_SCORE")',
  '',
].join('\n');

test('a .env that overrides a code default with another value gets a warning naming the key', () => {
  const { layout } = makeFixture({
    'ai-services/scene-generation/app/config.py': sceneConfig,
    'ai-services/scene-generation/.env': 'GEMINI_API_KEY=secret-value-123\nGEMINI_MODEL=gemini-old-image\nMAX_IMAGE_BYTES=10485760\nSCENE_PORT=18003\n',
  });

  const findings = checkSettingsDrift(layout, [layout.services.scene]);

  assert.equal(problems(findings).length, 1);
  assert.equal(problems(findings)[0].level, 'warn');
  assert.match(text(findings), /GEMINI_MODEL in ai-services\/scene-generation\/\.env overrides the code default \(gemini-new-image\)/);
  assert.doesNotMatch(text(findings), /gemini-old-image|secret-value-123/);
});

test('values equal to the code default, ports and secrets are not reported', () => {
  const { layout } = makeFixture({
    'ai-services/scene-generation/app/config.py': sceneConfig,
    'ai-services/scene-generation/.env': 'GEMINI_API_KEY=x\nGEMINI_MODEL=gemini-new-image\nMAX_IMAGE_BYTES=10485760\nSCENE_PORT=18013\nVISUAL_SEARCH_MIN_SCORE=0.45\n',
  });

  assert.deepEqual(problems(checkSettingsDrift(layout, [layout.services.scene])), []);
});
