// Helpers for the live AI round (#146). `npm run live:ai` sets LIVE_ROUND_DB and
// LIVE_STATE_DIR and stages the photos the tests upload in .e2e/live-inputs.
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { credentials } from 'e2e';
import { countCalls } from '../../../../tools/dev/live/calls.mjs';
import { pauseService as pause, resumeService as resume } from '../../../../tools/dev/live/services.mjs';

export { ARABIC_INDIC_DIGITS } from '../../tests/support/digits.ts';

type Inputs = {
  heldOut: { file: string; product: string; source: string }[];
  scenes: Record<'customerPlace' | 'branchRequest', { file: string; source: string }>;
};

export function inputs(): Inputs {
  return JSON.parse(readFileSync('.e2e/live-inputs/inputs.json', 'utf8'));
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run the round with npm run live:ai at the repository root`);
  return value;
}

/** Reads the round database, read-only: server state the screen cannot show. */
export function query<T = Record<string, unknown>>(sql: string, ...params: (string | number)[]): T[] {
  // The stack's queue worker writes between jobs; wait out its lock instead of failing the read.
  const db = new DatabaseSync(required('LIVE_ROUND_DB'), { readOnly: true, timeout: 10_000 });
  try {
    return db.prepare(sql).all(...params) as T[];
  } finally {
    db.close();
  }
}

type AiPart = 'chatbot' | 'visual-search' | 'scene-generation';

/** Pauses a real AI service (SIGSTOP), so Laravel meets an unresponsive service. */
export function pauseService(name: AiPart) {
  pause(required('LIVE_STATE_DIR'), name);
}

export function resumeService(name: AiPart) {
  resume(required('LIVE_STATE_DIR'), name);
}

/** Language and theme before the page's own scripts run; replies skip the typewriter. */
export async function usePreferences(browser, app: 'customer' | 'staff', language: 'ar' | 'en', theme: 'light' | 'dark') {
  await browser.addInitScript(([portal, lang, mode]) => {
    try {
      localStorage.setItem(`damascene.auth.${portal}.language.v1`, lang);
      localStorage.setItem(`damascene.auth.${portal}.theme.v1`, mode);
    } catch {
      // A document without storage (the blank page before the first navigation).
    }
  }, [app, language, theme]);
  await browser.emulateMedia({ reducedMotion: 'reduce' });
}

/**
 * Counts the page's own fetches to one API path, passing every call through unchanged: how
 * many started, how many the page aborted, and how many settled before that. It observes;
 * it never answers a request.
 */
export async function observeFetches(browser, pathname: string, method = 'POST') {
  await browser.addInitScript(([watched, verb]) => {
    const log = { started: 0, aborted: 0, settled: 0 };
    (window as unknown as { __liveFetches: Record<string, typeof log> }).__liveFetches ??= {};
    (window as unknown as { __liveFetches: Record<string, typeof log> }).__liveFetches[watched] = log;
    const original = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      const request = input instanceof Request ? input : null;
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const matches = new URL(url, window.location.href).pathname === watched
        && (init.method || request?.method || 'GET').toUpperCase() === verb;
      if (!matches) return original(input, init);
      log.started += 1;
      init.signal?.addEventListener('abort', () => { log.aborted += 1; }, { once: true });
      const pending = original(input, init);
      pending.then(() => { log.settled += 1; }, () => {});
      return pending;
    };
  }, [pathname, method]);
  return async () => browser.evaluate((watched) => (
    (window as unknown as { __liveFetches: Record<string, { started: number; aborted: number; settled: number }> }).__liveFetches[watched]
  ), pathname);
}

/** Requests an AI service answered on one route so far in this run, from its launcher log. */
export function serviceCalls(name: AiPart, route: string): { total: number; ok: number } {
  const log = readFileSync(path.join(required('LIVE_STATE_DIR'), 'logs', `${name}.log`), 'utf8');
  const calls = countCalls(log)[`POST ${route}`];
  return { total: calls?.total ?? 0, ok: calls?.byStatus['200'] ?? 0 };
}

/** Facts a test learns that its assertions do not carry, for the round report. */
export function note(test: string, facts: Record<string, unknown>) {
  appendFileSync(path.join(required('LIVE_ROUND_DIR'), 'notes.jsonl'), `${JSON.stringify({ test, ...facts })}\n`);
}

/** Signs a staff account in through the login form of the Admin panel or the store dashboard. */
export async function staffLogin({ app, browser, screen }, user: 'admin' | 'manager', loginPath: string) {
  const account = credentials.user(user);
  await browser.clearCookies();
  await app.open(loginPath);
  await screen.getByLabel('البريد الإلكتروني').fill(account.username);
  await screen.getByLabel('كلمة المرور').fill(account.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
}

/** Whether the page's image with this alt text has loaded real pixels. */
export async function imageLoaded(browser, alt: string): Promise<boolean> {
  return browser.evaluate((label: string) => {
    const image = Array.from(document.images).find((item) => item.alt === label);
    return Boolean(image?.complete && image.naturalWidth > 0);
  }, alt);
}

/** Products an earlier live round must not change: the visual-search queries' targets. */
export function heldOutProducts(): string[] {
  return inputs().heldOut.map((photo) => photo.product);
}

/**
 * A vision judgment of the screen as it is now. The judge also reads the test title, which names
 * later steps; the agent context in e2e.live.config.ts tells it not to wait for them.
 */
export function judgeScreen(agent, claim: string, params?: Record<string, string>) {
  return agent.assert(claim, { vision: true, ...(params ? { params } : {}) });
}

/** The visible text of the main landmark, for digit and wording checks. */
export async function mainText(browser): Promise<string> {
  return browser.evaluate(() => document.querySelector('main')?.innerText ?? '');
}

export async function fitsViewport(browser): Promise<boolean> {
  return browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}
