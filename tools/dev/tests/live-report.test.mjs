import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createLayout } from '../layout.mjs';
import { renderReport, SETTING_NAMES } from '../live/report.mjs';

// A test result as e2e's report.json writes it, trimmed to what the report reads.
function result(title, tags, status, { steps = [], appLog = [] } = {}) {
  return { kind: 'test', titlePath: [title], file: 'tests-live/x.e2e.ts', tags, status, attempts: [{ status, steps, appLog }] };
}

function judgment(calls, cache) {
  return { kind: 'agent', api: 'agent.assert', status: 'passed', model: { calls }, ...(cache ? { cache: { mode: cache } } : {}) };
}

// What collect.mjs gathers; `results` stands for the e2e run this round started.
function facts({ results = [], ...overrides } = {}) {
  return {
    round: '2026-12-09T13-41-38-212Z',
    startedAt: '2026-12-09T13:41:38.212Z',
    commit: { sha: '929978cd3d86dce30e7316d00d9d98aaf6cd7879', dirty: false },
    services: {},
    base: { photoFiles: 219, galleryImages: 214, heldOut: [] },
    inputs: { heldOut: [], scenes: {} },
    logs: {},
    notes: [],
    run: { startedAt: '2026-12-09T13:44:02.000Z', results },
    ...overrides,
  };
}

function line(report, start) {
  return report.split('\n').find((text) => text.startsWith(start));
}

test('a case passes only when every test tagged with it passed, and one that did not run is unverified', () => {
  const report = renderReport(facts({
    results: [
      result('finds a product', ['case:vs-result'], 'passed', { steps: [judgment(1)] }),
      result('replaces a search', ['case:vs-superseded', 'case:combo-en'], 'passed'),
      { ...result('english chat', ['case:combo-en'], 'failed'), attempts: [{ status: 'failed', steps: [], error: { message: 'expected 422 to be 403' } }] },
    ],
  }));
  assert.match(line(report, '| Result card'), /\| passed \|/);
  assert.match(line(report, '| English'), /\| failed \|/);
  assert.match(line(report, '| Unavailable'), /\| unverified \|/);
  assert.match(report, /^\*\*Not ready\*\*/m);
  assert.match(report, /\| finds a product \| passed \| 1 \|  \|/);
  assert.match(report, /\| english chat \| failed \| 0 \| expected 422 to be 403 \|/);
});

test('test-agent model calls are counted live apart from replayed steps, and zero live calls is a gap', () => {
  const report = renderReport(facts({
    results: [
      result('finds a product', ['case:vs-result'], 'passed', { steps: [judgment(1), judgment(2)] }),
      result('replays a step', ['case:combo-en'], 'passed', { steps: [judgment(0, 'self-finalized')] }),
    ],
  }));
  assert.match(report, /Test-agent model calls: 3 live in 2 steps; 1 step replayed from cache with no call\./);
  assert.doesNotMatch(report, /Verification gap/);

  const replayOnly = renderReport(facts({
    results: [result('replays a step', ['case:combo-en'], 'passed', { steps: [judgment(0, 'self-finalized')] })],
  }));
  assert.match(replayOnly, /Test-agent model calls: 0 live in 0 steps; 1 step replayed from cache with no call\./);
  assert.match(replayOnly, /\*\*Verification gap\*\*: no live test-agent model call/);
});

test('service calls, image generations and their estimated cost come from the logs, and only allowlisted settings are shown', () => {
  const report = renderReport(facts({
    services: {
      'scene-generation': { status: 'ok', model: 'gemini-3.1-flash-lite-image', place_model: 'gemini-nano-banana-3', api_key: 'sk-not-for-the-report' },
      chatbot: { status: 'ok', model: 'gemini-3.5-flash', kb_size: 2035 },
    },
    logs: {
      'scene-generation': [
        'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 200 OK"',
        'INFO:     127.0.0.1:1 - "POST /customer-edit HTTP/1.1" 200 OK',
        'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 200 OK"',
        'INFO:     127.0.0.1:2 - "POST /marketing HTTP/1.1" 200 OK',
        'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent "HTTP/1.1 200 OK"',
        'INFO:     127.0.0.1:3 - "POST /customer-edit HTTP/1.1" 200 OK',
      ].join('\n'),
      chatbot: 'INFO:     127.0.0.1:3 - "POST /chat HTTP/1.1" 200 OK\n',
    },
  }));
  assert.match(report, /\| scene-generation \| POST \/customer-edit \| 2 \| 200: 2 \|/);
  assert.match(report, /\| chatbot \| POST \/chat \| 1 \| 200: 1 \|/);
  assert.match(report, /Image generations: 3 provider calls in the scene service's log\./);
  assert.match(report, /\| gemini-3\.1-flash-lite-image \| 2 \| 200: 2 \| about 0\.067 USD at 0\.0336 USD per 1K image \(ADR 0026\) \|/);
  // A product in a customer's room is drawn by a model of its own, which costs more.
  assert.match(report, /\| gemini-nano-banana-3 \| 1 \| 200: 1 \| about 0\.060 USD at 0\.06 USD per 1K image \(ADR 0026\) \|/);
  assert.match(report, /\| scene-generation \| model: gemini-3\.1-flash-lite-image, place_model: gemini-nano-banana-3 \|/);
  assert.match(report, /\| chatbot \| model: gemini-3\.5-flash, kb_size: 2035 \|/);
  assert.doesNotMatch(report, /api_key|sk-not-for-the-report/);
});

test('browser errors and warnings are listed per test, with the ones a test causes on purpose labelled', () => {
  const entry = (source, level, text) => ({ source, level, text });
  const report = renderReport(facts({
    results: [
      result('signs in', ['case:scene-b'], 'passed', { appLog: [
        entry('network', 'warning', 'GET http://localhost:5173/api/staff/me 401 Unauthorized'),
        entry('console', 'info', 'Download the React DevTools'),
        entry('error', 'error', 'TypeError: x is undefined'),
      ] }),
      result('shows unavailable', ['case:vs-unavailable'], 'passed', { appLog: [
        entry('network', 'error', 'POST http://localhost:5173/api/visual-search 503 Service Unavailable'),
      ] }),
      result('another test', ['case:scene-a'], 'passed', { appLog: [
        entry('network', 'error', 'POST http://localhost:5173/api/visual-search 503 Service Unavailable'),
      ] }),
    ],
  }));
  assert.match(report, /Browser errors and warnings: 4, 2 unexplained\./);
  assert.match(report, /\| signs in \| warning \| GET http:\/\/localhost:5173\/api\/staff\/me 401 Unauthorized \| session check before sign-in \|/);
  assert.match(report, /\| signs in \| error \| TypeError: x is undefined \| \*\*unexplained\*\* \|/);
  assert.match(report, /\| shows unavailable \| error \| POST .*503 Service Unavailable \| visual search paused on purpose \|/);
  assert.match(report, /\| another test \| error \| POST .*503 Service Unavailable \| \*\*unexplained\*\* \|/);
  assert.doesNotMatch(report, /React DevTools/);
});

test('the report names the commit, the inputs, what tests recorded, and why tests did not run', () => {
  const report = renderReport(facts({
    commit: { sha: '929978cd3d86dce30e7316d00d9d98aaf6cd7879', dirty: true },
    base: { builtAt: '2026-12-09T13:41:38.205Z', commit: '929978cd', photoFiles: 219, galleryImages: 214, heldOut: ['صندوق 1/scene-souq-logo.png'] },
    inputs: {
      heldOut: [{ file: '.e2e/live-inputs/held-out-0.png', product: 'صندوق 1', source: 'صندوق 1/scene-souq-logo.png' }],
      scenes: { customerPlace: { file: '.e2e/live-inputs/living-room.jpg', source: 'living-room.jpg' } },
    },
    notes: [{ test: 'leave mid-generation', serviceAnswered: true, sceneRowKept: true }],
    notRunReason: 'scene-generation did not come up',
  }));
  assert.match(report, /Commit: `929978cd3d86` with uncommitted changes/);
  assert.match(report, /219 owner photos, 214 indexed gallery images, 1 held out of the index/);
  assert.match(report, /\| صندوق 1 \| صندوق 1\/scene-souq-logo\.png \|/);
  assert.match(report, /\| customerPlace \| living-room\.jpg \|/);
  assert.match(report, /\| leave mid-generation \| serviceAnswered: true, sceneRowKept: true \|/);
  assert.match(report, /\*\*The tests did not run\*\*: scene-generation did not come up\. Every case is unverified\./);
});

test('the report lists every network stand-in in the live test sources, and says so when there is none', () => {
  const found = renderReport(facts({ testSources: [
    { file: 'tests-live/chatbot.e2e.ts', text: "import { test } from '@e2e-dev/web';\n\n  await browser.route('**/api/chat', handler);\n" },
    { file: 'tests-live/support/round.ts', text: 'export const routeName = (route) => route.name;\n  await route.fulfill({ status: 200 });\n' },
  ] }));
  assert.match(found, /\*\*Stand-ins in covered paths: 2\*\*/);
  assert.match(found, /- `tests-live\/chatbot\.e2e\.ts:3`: `await browser\.route\('\*\*\/api\/chat', handler\);`/);
  assert.match(found, /- `tests-live\/support\/round\.ts:2`: `await route\.fulfill\(\{ status: 200 \}\);`/);

  const none = renderReport(facts({ testSources: [{ file: 'tests-live/chatbot.e2e.ts', text: "await browser.waitForResponse('**/api/chat');\n" }] }));
  assert.match(none, /Stand-ins in covered paths: none \(no `browser\.route`, `route\.fulfill` or `unroute` in the live tests\)\./);
});

test('an e2e report from before the round is not this round\'s: its tests are not counted', () => {
  const earlier = { startedAt: '2026-12-09T12:00:00.000Z', results: [result('finds a product', ['case:vs-result'], 'passed')] };
  const report = renderReport(facts({ run: earlier }));
  assert.match(report, /\*\*No test results\*\*: e2e wrote no report for this round \(see e2e\.log\)\. Every case is unverified\./);
  assert.match(line(report, '| Result card'), /\| unverified \|/);
  assert.doesNotMatch(report, /\| finds a product \|/);

  const missing = renderReport(facts({ run: null }));
  assert.match(missing, /\*\*No test results\*\*: e2e wrote no report for this round/);
});

test('the report names the test agent\'s model from the steps that called it', () => {
  const step = { ...judgment(1), model: { provider: 'chatgpt.responses', model: 'gpt-6-luna', calls: 1 } };
  const report = renderReport(facts({ results: [
    result('signs in', ['case:permissions'], 'passed', { steps: [{ kind: 'action', api: 'locator.fill', status: 'passed' }] }),
    result('finds a product', ['case:vs-result'], 'passed', { steps: [step] }),
  ] }));
  assert.match(report, /Test agent: chatgpt\.responses\/gpt-6-luna\./);

  assert.match(renderReport(facts()), /Test agent: none called\./);
});

test('a setup step is listed with the tests, so its failure shows, but it decides no case', () => {
  const setup = {
    ...result('save a customer session', ['case:vs-result'], 'failed'),
    kind: 'setup',
    attempts: [{ status: 'failed', steps: [], error: { message: 'login refused\nat sessions.setup.e2e.ts:12' } }],
  };
  const report = renderReport(facts({ results: [setup, result('finds a product', ['case:vs-result'], 'passed')] }));
  assert.match(report, /\| setup: save a customer session \| failed \| 0 \| login refused \|/);
  assert.match(line(report, '| Result card'), /\| passed \|/);
});

test('a generation by a model with no price on record is counted but not priced', () => {
  const provider = (model, status) => `INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent "HTTP/1.1 ${status}"`;
  const report = renderReport(facts({ logs: { 'scene-generation': [
    provider('gemini-3.1-flash-lite-image', '200 OK'),
    provider('gemini-3.1-flash-lite-image', '429 Too Many Requests'),
    provider('gemini-9-image', '200 OK'),
  ].join('\n') } }));
  assert.match(report, /Image generations: 3 provider calls in the scene service's log\./);
  assert.match(report, /\| gemini-3\.1-flash-lite-image \| 2 \| 200: 1, 429: 1 \| about 0\.034 USD at 0\.0336 USD per 1K image \(ADR 0026\) \|/);
  assert.match(report, /\| gemini-9-image \| 1 \| 200: 1 \| no price on record \|/);
});

test('a successful wish with no provider log is flagged in the generation count', () => {
  const report = renderReport(facts({ logs: { 'scene-generation': 'INFO: 127.0.0.1:1 - "POST /product-wish HTTP/1.1" 200 OK' } }));
  assert.match(report, /1 generation the scene service answered has no provider call/);
});

test('generation requests the service answered without a logged provider call are flagged as missing from the count', () => {
  const report = renderReport(facts({ logs: { 'scene-generation': [
    'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 200 OK"',
    'INFO:     127.0.0.1:1 - "POST /customer-edit HTTP/1.1" 200 OK',
    'INFO:     127.0.0.1:2 - "POST /marketing HTTP/1.1" 200 OK',
    'INFO:     127.0.0.1:3 - "POST /marketing HTTP/1.1" 502 Bad Gateway',
  ].join('\n') } }));
  assert.match(report, /\*\*1 generation the scene service answered has no provider call in its log\*\*/);

  const matched = renderReport(facts({ logs: { 'scene-generation': [
    'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 200 OK"',
    'INFO:     127.0.0.1:1 - "POST /customer-edit HTTP/1.1" 200 OK',
  ].join('\n') } }));
  assert.doesNotMatch(matched, /has no provider call/);
});

test('each part\'s allowlisted settings are shown, and any other name it is given is left out', () => {
  const report = renderReport(facts({ settings: {
    backend: { SCENE_SERVICE_URL: 'http://127.0.0.1:18003', SCENE_SERVICE_TIMEOUT: '180', SCENE_SERVICE_API_KEY: 'sk-backend-secret' },
    'scene-generation': { GEMINI_MODEL: 'gemini-3.1-flash-lite-image', GEMINI_THINKING_LEVEL: 'high', GEMINI_API_KEY: 'sk-gemini-secret' },
  } }));
  assert.match(report, /\| backend \| SCENE_SERVICE_URL: http:\/\/127\.0\.0\.1:18003, SCENE_SERVICE_TIMEOUT: 180 \|/);
  assert.match(report, /\| scene-generation \| GEMINI_MODEL: gemini-3\.1-flash-lite-image, GEMINI_THINKING_LEVEL: high \|/);
  assert.doesNotMatch(report, /API_KEY|sk-backend-secret|sk-gemini-secret/);
});

test('every setting the report asks for is one that its part reads', () => {
  const { backend, services } = createLayout();
  const code = {
    backend: path.join(backend.dir, 'config/services.php'),
    ...Object.fromEntries(Object.values(services).map((service) => [service.name, service.configFile])),
  };
  const unknown = Object.entries(SETTING_NAMES).flatMap(([part, names]) => {
    const source = readFileSync(code[part], 'utf8');
    // pydantic matches a setting's name in any case, and some services write theirs in lower case.
    return names.filter((name) => !new RegExp(`\\b${name}\\b`, 'i').test(source)).map((name) => `${part}: ${name}`);
  });
  assert.deepEqual(unknown, []);
});

test('an AI service that answered no request while tests ran is flagged, since no case reached it', () => {
  const report = renderReport(facts({
    results: [result('finds a product', ['case:vs-result'], 'passed')],
    logs: {
      chatbot: 'INFO:     127.0.0.1:3 - "POST /chat HTTP/1.1" 200 OK\n',
      'visual-search': 'INFO:     127.0.0.1:4 - "GET /health HTTP/1.1" 200 OK\n',
      'scene-generation': '',
    },
  }));
  assert.match(report, /\*\*No request reached visual-search, scene-generation in this round\*\*/);

  const notRun = renderReport(facts({ notRunReason: 'chatbot did not come up', logs: { chatbot: '' } }));
  assert.doesNotMatch(notRun, /No request reached/);
});

test('each case names the earlier live evidence it builds on, or that it is new after #136', () => {
  const report = renderReport(facts());
  assert.match(line(report, '| Path A'), /\| unverified \| #118 and #119 server paths \(`live-report-118-119\.html`\) \|$/);
  assert.match(line(report, '| Leaving mid-generation'), /\| unverified \| none: new after #136 \|$/);
});

test('a round cut short says why at the top, so an unverified case is not left unexplained', () => {
  const report = renderReport(facts({
    stoppedReason: 'e2e ran for more than 45 minutes and was stopped',
    results: [result('finds a product', ['case:vs-result'], 'passed')],
  }));
  assert.match(report, /^\*\*The round was cut short\*\*: e2e ran for more than 45 minutes and was stopped\./m);
  assert.match(line(report, '| Unavailable'), /\| unverified \|/);
  assert.doesNotMatch(renderReport(facts()), /cut short/);

  // Stopped before e2e wrote its report: the tests may well have run, so it must not say they did not.
  const stopped = renderReport(facts({ run: null, stoppedReason: 'e2e ran for more than 45 minutes and was stopped' }));
  assert.match(stopped, /\*\*No test results\*\*/);
  assert.doesNotMatch(stopped, /did not run/);
});

test('a --serve round records every hand run and gives no readiness verdict', () => {
  const run = (name, results) => ({ name, run: { startedAt: '2026-12-09T13:44:02.000Z', results } });
  const report = renderReport(facts({
    run: null,
    handRuns: [
      run('101500', [{ ...result('path C', ['case:scene-c'], 'failed'), attempts: [{ status: 'failed', steps: [judgment(1)], error: { message: 'no download' } }] }]),
      run('102000', [
        result('path C', ['case:scene-c'], 'passed', { steps: [judgment(1)] }),
        { ...result('not selected', [], 'skipped'), selected: false },
        { ...result('skipped on purpose', [], 'skipped'), selected: true },
      ]),
    ],
  }));
  assert.match(report, /^# Live AI round \S+ \(--serve\)$/m);
  assert.match(report, /\| 101500 \| path C \| failed \| 1 \| no download \|/);
  assert.match(report, /\| 102000 \| path C \| passed \| 1 \|  \|/);
  assert.match(report, /Test-agent model calls: 2 live in 2 steps/);
  assert.doesNotMatch(report, /not selected/);
  assert.match(report, /\| 102000 \| skipped on purpose \| skipped \|/);
  assert.doesNotMatch(report, /Ready on this round|\*\*Not ready\*\*|The tests did not run/);

  const none = renderReport(facts({ run: null, handRuns: [] }));
  assert.match(none, /No test run by hand wrote a report\./);
});

test('scene generations are totalled across rounds, and a round with no saved log is named, not counted as zero', () => {
  const call = 'INFO:httpx:HTTP Request: POST https://x/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 200 OK"';
  const report = renderReport(facts({
    spend: [
      { round: 'round-a', log: [call, call].join('\n') },
      { round: 'round-b', log: '' },
      { round: 'round-c', log: null },
      { round: 'round-d', log: call },
      // A call the provider refused is not a generation, and a model with no price adds no cost.
      { round: 'round-e', log: [call.replace('200 OK', '429 Too Many Requests'), call.replace('gemini-3.1-flash-lite-image', 'gemini-9-image')].join('\n') },
    ],
  }));
  assert.match(report, /\| round-a \| 2 \| 2 \|/);
  assert.match(report, /\| round-d \| 1 \| 1 \|/);
  assert.doesNotMatch(report, /\| round-b \|/);
  assert.match(report, /\| round-e \| 2 \| 1 \|/);
  assert.match(report, /All saved rounds: 4 generations answered of 5 provider calls, about 0\.101 USD/);
  assert.match(report, /No price on record for gemini-9-image, so their cost is not in that sum\./);
  assert.match(report, /No scene log was saved for round-c/);
});
