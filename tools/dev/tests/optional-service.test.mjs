// mosaic-restore is optional: a machine without its .venv or its key still runs the rest of the
// application. The other AI services stop the run as before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkKeys } from '../checks/keys.mjs';
import { checkPythonEnvironments } from '../checks/python.mjs';
import { hasFailure } from '../findings.mjs';
import { checkHealth } from '../health.mjs';
import { buildParts, healthOf, jobsOf, leaveOutUnready, portsOf } from '../parts.mjs';
import { makeFixture, SENTINELS } from './fixture.mjs';

const backendEnv = [
  'APP_KEY=base64:AAAA', 'REVERB_APP_ID=local', 'REVERB_APP_KEY=damascene-local-key', 'REVERB_APP_SECRET=local-secret',
  `CHATBOT_API_KEY=${SENTINELS.chatbot}`, `SCENE_SERVICE_API_KEY=${SENTINELS.scene}`,
  `VISUAL_SEARCH_API_KEY=${SENTINELS.visualSearch}`, `MOSAIC_SERVICE_API_KEY=${SENTINELS.mosaic}`,
].join('\n');
const files = () => ({
  'backend/.env': backendEnv,
  'ai-services/damascene-chatbot/.env': `LLM_API_KEY=${SENTINELS.llm}\nAPI_KEY=${SENTINELS.chatbot}\n`,
  'ai-services/scene-generation/.env': `GEMINI_API_KEY=${SENTINELS.gemini}\nSCENE_SERVICE_API_KEY=${SENTINELS.scene}\n`,
  'ai-services/visual-search/.env': `VISUAL_SEARCH_API_KEY=${SENTINELS.visualSearch}\n`,
  'ai-services/mosaic-restore/.env': `MOSAIC_SERVICE_API_KEY=${SENTINELS.mosaic}\n`,
});

function plan(changes = {}) {
  const { layout } = makeFixture({ ...files(), ...changes });
  const { findings, leftOut } = leaveOutUnready(layout, checkKeys(layout, { ai: true, env: {} }));
  return { layout, findings, parts: buildParts(layout, { leftOut }) };
}
const named = (parts, name) => parts.find((part) => part.name === name);

test('with its key, mosaic-restore starts on 18004 and its end does not end the run', () => {
  const { findings, parts } = plan();

  assert.equal(hasFailure(findings), false);
  const part = named(jobsOf(parts), 'mosaic-restore');
  assert.equal(part.port, 18004);
  assert.equal(part.url, 'http://127.0.0.1:18004/health');
  assert.equal(part.essential, false);
  assert.deepEqual(part.args.slice(-4), ['--host', '127.0.0.1', '--port', '18004']);
  assert.match(part.fix, /ACTIVE\.sha256/);
});

for (const [name, changes] of [
  ['no .env', { 'ai-services/mosaic-restore/.env': undefined }],
  ['an empty key', { 'ai-services/mosaic-restore/.env': 'MOSAIC_SERVICE_API_KEY=\n' }],
  ['no key in Laravel', { 'backend/.env': backendEnv.replace(/\nMOSAIC_SERVICE_API_KEY=.*/, '') }],
  ['another key than Laravel', { 'ai-services/mosaic-restore/.env': `MOSAIC_SERVICE_API_KEY=${SENTINELS.stale}\n` }],
]) {
  test(`with ${name}, mosaic-restore is left out with a warning and the rest starts`, async () => {
    const { findings, parts } = plan(changes);

    assert.equal(hasFailure(findings), false);
    const warnings = findings.filter((finding) => finding.level === 'warn');
    assert.deepEqual(warnings.map((finding) => finding.part), ['mosaic-restore']);
    assert.match(warnings[0].fix, /secrets:sync/);
    assert.equal(named(jobsOf(parts), 'mosaic-restore'), undefined);
    assert.equal(named(portsOf(parts), 'mosaic-restore'), undefined);
    for (const other of ['backend', 'queue', 'customer', 'chatbot', 'visual-search', 'scene-generation']) assert.ok(named(jobsOf(parts), other), other);
    const [row] = await checkHealth([named(healthOf(parts), 'mosaic-restore')]);
    assert.equal(row.state, 'skipped');
    assert.match(row.detail, /npm run doctor/);
  });
}

test('without its .venv it is left out too, while another service without one still stops the run', () => {
  const { layout } = makeFixture();
  const missing = (service) => leaveOutUnready(layout, checkPythonEnvironments(layout, [service]));

  assert.deepEqual([...missing(layout.services.mosaic).leftOut], ['mosaic-restore']);
  assert.equal(hasFailure(missing(layout.services.mosaic).findings), false);
  assert.deepEqual([...missing(layout.services.scene).leftOut], []);
  assert.equal(hasFailure(missing(layout.services.scene).findings), true);
});

test('another service without its key still stops the run', () => {
  const { findings, parts } = plan({ 'ai-services/scene-generation/.env': `GEMINI_API_KEY=${SENTINELS.gemini}\n` });
  assert.equal(hasFailure(findings), true);
  assert.ok(named(jobsOf(parts), 'mosaic-restore'));
});

test('--no-ai leaves it out with the other AI services', () => {
  const { layout } = makeFixture();
  assert.match(named(buildParts(layout, { ai: false }), 'mosaic-restore').skipped, /--no-ai/);
});
