// Renders the live AI round report (#146) from what the round collected. Pure: collect.mjs
// gathers the facts (e2e's report.json, the services' logs and health, the dataset manifests)
// and writes the result.
import { countCalls, countProviderCalls } from './calls.mjs';

// Health fields that describe a service's setup; anything else a service reports stays out.
const SETTINGS = ['model', 'place_model', 'kb_size', 'environment', 'version', 'build'];

// The settings the report shows for each part, by name. collect.mjs reads only these, and the
// report drops any other name, so a key or token never reaches the report.
export const SETTING_NAMES = {
  backend: ['CHATBOT_URL', 'CHATBOT_TIMEOUT', 'SCENE_SERVICE_URL', 'SCENE_SERVICE_TIMEOUT', 'VISUAL_SEARCH_SERVICE_URL', 'VISUAL_SEARCH_TIMEOUT', 'MOSAIC_SERVICE_URL'],
  chatbot: ['LLM_MODEL', 'LLM_REASONING_EFFORT', 'LLM_TEMPERATURE', 'LLM_TIMEOUT', 'EMBEDDING_MODEL', 'TOP_K'],
  'visual-search': ['MODEL_NAME', 'VISUAL_SEARCH_MIN_SCORE', 'DEVICE'],
  'scene-generation': ['GEMINI_MODEL', 'GEMINI_THINKING_LEVEL', 'GEMINI_MARKETING_THINKING_LEVEL', 'GEMINI_PLACE_MODEL', 'GEMINI_PLACE_THINKING_LEVEL', 'GEMINI_TIMEOUT_SECONDS', 'MAX_IMAGE_BYTES', 'CUSTOMER_EDIT_MAX_OUTPUT_BYTES'],
  'mosaic-restore': ['MOSAIC_TIME_LIMIT_SECONDS', 'MOSAIC_MAX_IMAGE_SIDE', 'MOSAIC_MAX_IMAGE_BYTES'],
};
// USD per 1K image for each scene model with a price on record (ADR 0026); an estimate, not a bill.
const USD_PER_IMAGE = { 'gemini-3.1-flash-lite-image': 0.0336, 'gemini-nano-banana-3': 0.06 };

// Where earlier live evidence for a case is (in ~/.local/share/damascene-art/live-133/).
const RANKING_117 = '#117 ranking (`visual-search-report-117.html`)';
const SCENES_118_119 = '#118 and #119 server paths (`live-report-118-119.html`)';
const NEW = 'none: new after #136';

// The brief's cases. Each live test names the cases it covers with a `case:<id>` tag; `earlier`
// keeps what this round adds after #136 apart from what earlier rounds showed.
export const CASES = [
  { id: 'vs-result', area: 'Visual search', name: 'Result card, its fields and where it leads', earlier: RANKING_117 },
  { id: 'vs-superseded', area: 'Visual search', name: 'A newer photo cancels the search in flight', earlier: NEW },
  { id: 'vs-unavailable', area: 'Visual search', name: 'Unavailable service shown, retry recovers', earlier: NEW },
  { id: 'chat-reply', area: 'Chat drawer', name: 'Formatted reply from the real model', earlier: '#118 and #193 answers (`chat-policy-round2.json`)' },
  { id: 'chat-history', area: 'Chat drawer', name: 'History after close, reopen and reload', earlier: NEW },
  { id: 'chat-limit', area: 'Chat drawer', name: 'The real rate-limit message', earlier: NEW },
  { id: 'chat-retry', area: 'Chat drawer', name: 'Retry gets an answer', earlier: NEW },
  { id: 'scene-c', area: 'Scenes', name: 'Path C: customer scene editor', earlier: SCENES_118_119 },
  { id: 'scene-duplicate', area: 'Scenes', name: 'Duplicate submit sends one request', earlier: NEW },
  { id: 'scene-download', area: 'Scenes', name: 'Download as JPEG', earlier: NEW },
  { id: 'scene-handoff', area: 'Scenes', name: 'Handoff to a custom order', earlier: NEW },
  { id: 'scene-leave', area: 'Scenes', name: 'Leaving mid-generation', earlier: NEW },
  { id: 'scene-b', area: 'Scenes', name: 'Path B: Admin marketing scene saved to the gallery', earlier: SCENES_118_119 },
  { id: 'scene-a', area: 'Scenes', name: 'Path A: branch request scene approved once', earlier: SCENES_118_119 },
  { id: 'combo-en', area: 'Combinations', name: 'English', earlier: NEW },
  { id: 'combo-dark', area: 'Combinations', name: 'Dark theme', earlier: NEW },
  { id: 'combo-mobile', area: 'Combinations', name: 'Phone width (390)', earlier: NEW },
  { id: 'combo-digits', area: 'Combinations', name: '0-9 digits only', earlier: NEW },
  { id: 'permissions', area: 'Combinations', name: 'Permissions', earlier: '#118 and #119 refusals: 401, unsigned preview 403 (`live-report-118-119.html`)' },
];

const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ').slice(0, 240);
// Tests decide cases; setup steps (sessions.setup.e2e.ts) are listed beside them so a failure shows.
const tests = (results) => (results ?? []).filter((entry) => entry.kind === 'test');
const runRows = (results) => (results ?? []).filter((entry) => entry.kind === 'test' || entry.kind === 'setup');
const title = (entry) => `${entry.kind === 'setup' ? 'setup: ' : ''}${entry.titlePath.at(-1)}`;

function caseStatus(id, results) {
  const covering = tests(results).filter((entry) => entry.tags?.includes(`case:${id}`));
  if (covering.some((entry) => entry.status === 'failed')) return 'failed';
  if (covering.length && covering.every((entry) => entry.status === 'passed')) return 'passed';
  return 'unverified';
}

// A step e2e replayed in full from its cache, with no model call (StepCacheInfo in e2e's
// dist/run/steps.d.ts; ADR 0027).
const replayed = (step) => step.cache?.mode === 'self-finalized';

const liveCalls = (entry) => (entry.attempts ?? []).flatMap((attempt) => attempt.steps ?? [])
  .filter((step) => !replayed(step))
  .reduce((sum, step) => sum + (step.model?.calls ?? 0), 0);

// The first line of a failure, which names the assertion; the full text is in e2e's report.
const failure = (entry) => (entry.attempts ?? []).map((attempt) => attempt.error?.message).find(Boolean)?.split('\n')[0] ?? '';

function testsTable(facts) {
  return [
    '| Test | Status | Live model calls | Failure |',
    '| --- | --- | --- | --- |',
    ...runRows(facts.results).map((entry) => `| ${cell(title(entry))} | ${entry.status} | ${liveCalls(entry)} | ${cell(failure(entry))} |`),
  ];
}

function casesSection(facts) {
  const rows = CASES.map((entry) => ({ ...entry, status: caseStatus(entry.id, facts.results) }));
  const ready = rows.every((row) => row.status === 'passed');
  return {
    ready,
    lines: [
      ready
        ? "**Ready on this round's evidence**, provided no P0 or P1 defect from it is open."
        : '**Not ready**: a case failed or is unverified.',
      '',
      '| Case | Area | Status | Earlier live evidence |',
      '| --- | --- | --- | --- |',
      ...rows.map((row) => `| ${row.name} | ${row.area} | ${row.status} | ${row.earlier} |`),
      '',
      ...testsTable(facts),
    ],
  };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Live judgment steps against replayed ones (ADR 0027): a replayed step spends no model call.
function agentSection(facts) {
  const steps = runRows(facts.results).flatMap((entry) => (entry.attempts ?? []).flatMap((attempt) => (
    (attempt.steps ?? []).filter((step) => step.kind === 'agent')
  )));
  const replayedSteps = steps.filter(replayed);
  const live = steps.filter((step) => !replayed(step) && (step.model?.calls ?? 0) > 0);
  const calls = live.reduce((sum, step) => sum + step.model.calls, 0);
  return [
    '## Test agent',
    '',
    `Test-agent model calls: ${calls} live in ${plural(live.length, 'step')}; ${plural(replayedSteps.length, 'step')} replayed from cache with no call.`,
    ...(calls === 0 ? ['', '**Verification gap**: no live test-agent model call in this round.'] : []),
  ];
}

// Browser log lines a test causes on purpose. `when` limits a rule to tests tagged with that case.
const EXPECTED = [
  { pattern: /\/api\/(customers|staff)\/me 401\b/, why: 'session check before sign-in' },
  { pattern: /\/api\/visual-search 503\b/, when: 'vs-unavailable', why: 'visual search paused on purpose' },
  { pattern: /\/api\/chat 42[29]\b/, when: 'chat-limit', why: 'the limit test reaching the real limit' },
  { pattern: /\/api\/(customers|staff)\/scene\/\S+ 40[13]\b/, when: 'permissions', why: 'a refusal the permissions test checks' },
];

function browserSection(facts) {
  const rows = runRows(facts.results).flatMap((entry) => (entry.attempts ?? []).flatMap((attempt) => (attempt.appLog ?? [])
    .filter((log) => log.level !== 'info')
    .map((log) => {
      const known = EXPECTED.find((rule) => rule.pattern.test(log.text) && (!rule.when || entry.tags?.includes(`case:${rule.when}`)));
      return { test: title(entry), log, why: known?.why };
    })));
  const unexplained = rows.filter((row) => !row.why).length;
  return [
    '## Browser errors and warnings',
    '',
    `Browser errors and warnings: ${rows.length}, ${unexplained} unexplained.`,
    ...(rows.length ? [
      '',
      '| Test | Level | Entry | Why |',
      '| --- | --- | --- | --- |',
      ...rows.map((row) => `| ${cell(row.test)} | ${row.log.level} | ${cell(row.log.text)} | ${row.why ?? '**unexplained**'} |`),
    ] : []),
  ];
}

// The scene service's routes that each make one image generation.
const GENERATION_ROUTES = ['POST /customer-edit', 'POST /product-wish', 'POST /marketing'];
const succeeded = (byStatus) => Object.entries(byStatus).filter(([status]) => status.startsWith('2')).reduce((sum, [, n]) => sum + n, 0);
// Estimated USD of a model's successful calls, or undefined with no price on record.
const estimate = (model, count) => (USD_PER_IMAGE[model] === undefined ? undefined : succeeded(count.byStatus) * USD_PER_IMAGE[model]);
const statuses = (byStatus) => Object.entries(byStatus).map(([status, count]) => `${status}: ${count}`).join(', ');

function servicesSection(facts) {
  const configured = Object.entries(SETTING_NAMES).filter(([part]) => facts.settings?.[part]).map(([part, names]) => {
    const shown = names.filter((name) => facts.settings[part][name] !== undefined).map((name) => `${name}: ${facts.settings[part][name]}`);
    return `| ${part} | ${shown.join(', ') || 'none found'} |`;
  });
  const settings = Object.entries(facts.services ?? {}).map(([name, health]) => {
    const shown = SETTINGS.filter((key) => health?.[key] !== undefined).map((key) => `${key}: ${health[key]}`);
    return `| ${name} | ${shown.join(', ') || 'none reported'} |`;
  });
  const calls = Object.entries(facts.logs ?? {}).flatMap(([name, text]) => (
    Object.entries(countCalls(text)).map(([route, count]) => `| ${name} | ${route} | ${count.total} | ${statuses(count.byStatus)} |`)
  ));
  // A service the tests never reached is not evidence for any case that names it.
  const idle = facts.results.length
    ? Object.entries(facts.logs ?? {}).filter(([, text]) => !Object.keys(countCalls(text)).length).map(([name]) => name)
    : [];
  const sceneLog = facts.logs?.['scene-generation'] ?? '';
  const images = Object.entries(countProviderCalls(sceneLog));
  const generations = images.reduce((sum, [, count]) => sum + count.total, 0);
  // Provider calls are httpx's INFO request lines (httpx/_client.py logs every response); with a
  // quieter LOG_LEVEL they vanish, and the count and cost would miss generations.
  const answered = Object.entries(countCalls(sceneLog))
    .filter(([route]) => GENERATION_ROUTES.includes(route))
    .reduce((sum, [, count]) => sum + succeeded(count.byStatus), 0);
  const unlogged = answered - images.reduce((sum, [, count]) => sum + succeeded(count.byStatus), 0);
  const cost = (model, count) => (estimate(model, count) === undefined
    ? 'no price on record'
    : `about ${estimate(model, count).toFixed(3)} USD at ${USD_PER_IMAGE[model]} USD per 1K image (ADR 0026)`);
  return [
    '## AI services',
    '',
    '| Part | Settings in effect (round environment, else .env, else code default) |',
    '| --- | --- |',
    ...configured,
    '',
    '| Service | Reported by /health |',
    '| --- | --- |',
    ...settings,
    '',
    '| Service | Route | Requests | Statuses |',
    '| --- | --- | --- | --- |',
    ...(calls.length ? calls : ['| none | | 0 | |']),
    ...(idle.length ? ['', `**No request reached ${idle.join(', ')} in this round**.`] : []),
    '',
    `Image generations: ${generations} provider calls in the scene service's log. Cost is estimated from the calls that succeeded; it is not a bill.`,
    ...(images.length ? [
      '',
      '| Model | Calls | Statuses | Estimated cost |',
      '| --- | --- | --- | --- |',
      ...images.map(([model, count]) => `| ${model} | ${count.total} | ${statuses(count.byStatus)} | ${cost(model, count)} |`),
    ] : []),
    ...(unlogged > 0 ? ['', `**${plural(unlogged, 'generation')} the scene service answered ${unlogged === 1 ? 'has' : 'have'} no provider call in its log**: the count and cost above miss ${unlogged === 1 ? 'it' : 'them'}.`] : []),
  ];
}

// Image generations of every round that saved its scene log, so the spend against the owner's
// budget is not added up by hand.
function spendSection(facts) {
  if (!facts.spend?.length) return [];
  const rounds = facts.spend.filter((entry) => entry.log !== null)
    .map((entry) => ({ round: entry.round, models: Object.entries(countProviderCalls(entry.log)) }))
    .filter((entry) => entry.models.length);
  const total = (entry, value) => entry.models.reduce((sum, [model, count]) => sum + value(model, count), 0);
  const calls = (entry) => total(entry, (model, count) => count.total);
  const answered = (entry) => total(entry, (model, count) => succeeded(count.byStatus));
  const usd = (entry) => total(entry, (model, count) => estimate(model, count) ?? 0);
  const sum = (value) => rounds.reduce((all, entry) => all + value(entry), 0);
  const unpriced = [...new Set(rounds.flatMap((entry) => entry.models)
    .filter(([model, count]) => estimate(model, count) === undefined).map(([model]) => model))];
  const unsaved = facts.spend.filter((entry) => entry.log === null).map((entry) => entry.round);
  return [
    '',
    '## Scene generations across live rounds',
    '',
    `All saved rounds: ${sum(answered)} generations answered of ${plural(sum(calls), 'provider call')}, about ${sum(usd).toFixed(3)} USD (ADR 0026), from the scene logs kept in the live folder. Generations made outside \`npm run live:ai\` are not in it.`,
    ...(unpriced.length ? [`No price on record for ${unpriced.join(', ')}, so their cost is not in that sum.`] : []),
    ...(rounds.length ? [
      '',
      '| Round | Provider calls | Answered | Estimated USD |',
      '| --- | --- | --- | --- |',
      ...rounds.map((entry) => `| ${entry.round} | ${calls(entry)} | ${answered(entry)} | ${usd(entry).toFixed(3)} |`),
    ] : []),
    ...(unsaved.length ? ['', `No scene log was saved for ${unsaved.join(', ')}: whatever they spent is not counted.`] : []),
  ];
}

// The runs a --serve round made by hand. It gives no readiness verdict: a hand run may be a
// deliberate break.
function handRunsSection(facts) {
  // e2e also lists every test a run's command did not select, skipped with `selected: false`
  // (nonRunResult in its dist/run/units.js).
  const rows = facts.handRuns.flatMap(({ name, run }) => runRows(run.results)
    .filter((entry) => entry.selected !== false)
    .map((entry) => `| ${name} | ${cell(title(entry))} | ${entry.status} | ${liveCalls(entry)} | ${cell(failure(entry))} |`));
  return [
    '## Tests run by hand',
    '',
    '`--serve` keeps the stack up for tests run by hand, so this report records what ran and gives no readiness verdict.',
    '',
    ...(rows.length ? ['| Run | Test | Status | Live model calls | Failure |', '| --- | --- | --- | --- | --- |', ...rows] : ['No test run by hand wrote a report.']),
  ];
}

// Server-level live evidence from #117-#119, referenced rather than repeated (#146 brief).
const EARLIER_EVIDENCE = [
  '`visual-search-report-117.html` (owner-approved): same photo ranked 1st 10/10, another photo of the product in the top 5 5/5, "no match" 6/6, median 0.11 s.',
  '`live-report-118-119.html`: paths A, B and C live, unsigned preview 403, a scene added once and never primary, 401/422/503 in Arabic, 11 paid images for about 0.31 USD.',
  '`chat-policy-round2.json` (#193) and `chat-nfr-p06-round*.json`: two rounds of 30 answers, p50 8.1 and 5.5 s, p95 23.5 and 18.2 s. NFR-P06 stays unverified until measured from the deployment host.',
];

// What the round uses besides the real stack. None answers a request in place of a service.
const INSTRUMENTS = [
  'A fetch observer in the page counts the requests it starts, aborts and settles; it passes every call through.',
  'SIGSTOP and SIGCONT on the visual-search process group, so Laravel meets an unresponsive service (503, and a search kept in flight).',
  'Empty chat messages (422, no model call) spend the real per-minute chat limit before the limit test sends a real one.',
  'Read-only queries on the round database, and request counts from the services\' own logs.',
];

const short = (sha) => (sha ? sha.slice(0, 12) : 'unknown');

// The model the test agent called, from the first step that names one.
function agentModel(results) {
  const step = runRows(results).flatMap((entry) => (entry.attempts ?? []).flatMap((attempt) => attempt.steps ?? []))
    .find((candidate) => candidate.model?.provider);
  return step ? `${step.model.provider}/${step.model.model}` : 'none called';
}

function provenanceSection(facts) {
  const base = facts.base ?? {};
  const scenes = Object.entries(facts.inputs?.scenes ?? {});
  return [
    `Commit: \`${short(facts.commit?.sha)}\`${facts.commit?.dirty ? ' with uncommitted changes' : ''}. Test agent: ${agentModel(facts.results)}.`,
    '',
    '## Inputs',
    '',
    `Isolated dataset built ${base.builtAt ?? 'at an unknown time'} at \`${short(base.commit)}\`: ${base.photoFiles ?? '?'} owner photos, ${base.galleryImages ?? '?'} indexed gallery images, ${(base.heldOut ?? []).length} held out of the index. Photos stay outside the repository.`,
    '',
    '| Visual-search query product | Held-out photo |',
    '| --- | --- |',
    ...(facts.inputs?.heldOut ?? []).map((photo) => `| ${photo.product} | ${photo.source} |`),
    '',
    '| Scene input | Photo |',
    '| --- | --- |',
    ...scenes.map(([use, photo]) => `| ${use} | ${photo.source} |`),
  ];
}

function notesSection(facts) {
  if (!facts.notes?.length) return [];
  return [
    '## Recorded facts',
    '',
    '| Test | Facts |',
    '| --- | --- |',
    ...facts.notes.map(({ test, ...rest }) => `| ${test} | ${Object.entries(rest).map(([key, value]) => `${key}: ${value}`).join(', ')} |`),
    '',
  ];
}

// Lines in the live tests that would answer a request in place of the real stack; the brief
// allows none in covered paths.
const STAND_IN = /\b(browser\.route|\.fulfill|browser\.unroute)\s*\(/;

function standInLines(facts) {
  const found = (facts.testSources ?? []).flatMap(({ file, text }) => text.split('\n')
    .map((line, index) => ({ file, line: index + 1, text: line }))
    .filter((hit) => STAND_IN.test(hit.text)));
  if (!found.length) return ['Stand-ins in covered paths: none (no `browser.route`, `route.fulfill` or `unroute` in the live tests).'];
  return [
    `**Stand-ins in covered paths: ${found.length}**`,
    '',
    ...found.map((hit) => `- \`${hit.file}:${hit.line}\`: \`${hit.text.trim()}\``),
  ];
}

function referencesSection(facts) {
  return [
    '## Earlier live evidence',
    '',
    'In `~/.local/share/damascene-art/live-133/`, referenced, not repeated; the Cases table names what each case builds on.',
    '',
    ...EARLIER_EVIDENCE.map((item) => `- ${item}`),
    '',
    '## Instruments',
    '',
    ...INSTRUMENTS.map((item) => `- ${item}`),
    '',
    ...standInLines(facts),
  ];
}

// e2e's report.json is this round's only when its run started after the round did; an older one
// is left from an earlier run, and this round's tests wrote none.
export function roundRun(run, startedAt) {
  return run && new Date(run.startedAt) >= new Date(startedAt) ? run : null;
}

export function renderReport(collected) {
  const { handRuns } = collected;
  const run = handRuns ? null : roundRun(collected.run, collected.startedAt);
  const notRunReason = handRuns
    ? undefined
    : collected.notRunReason ?? (run ? undefined : 'e2e wrote no report for this round (see e2e.log)');
  const results = handRuns ? handRuns.flatMap((hand) => hand.run.results) : notRunReason ? [] : run.results;
  const facts = { ...collected, notRunReason, results };
  // Without a report from this round's run, whether any test ran is unknown.
  const noReport = !handRuns && !collected.notRunReason && !run;
  return [
    `# Live AI round ${facts.round}${handRuns ? ' (--serve)' : ''}`,
    '',
    ...(facts.stoppedReason ? [`**The round was cut short**: ${facts.stoppedReason}. A case whose test did not finish is unverified.`, ''] : []),
    ...(facts.notRunReason ? [`**${noReport ? 'No test results' : 'The tests did not run'}**: ${facts.notRunReason}. Every case is unverified.`, ''] : []),
    ...provenanceSection(facts),
    '',
    ...(handRuns ? handRunsSection(facts) : ['## Cases', '', ...casesSection(facts).lines]),
    '',
    ...agentSection(facts),
    '',
    ...servicesSection(facts),
    ...spendSection(facts),
    '',
    ...browserSection(facts),
    '',
    ...notesSection(facts),
    ...referencesSection(facts),
    '',
  ].join('\n');
}
