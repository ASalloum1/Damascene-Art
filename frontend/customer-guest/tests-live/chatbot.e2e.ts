import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { pageLook } from '../tests/support/looks.ts';
import { ARABIC_INDIC_DIGITS, fitsViewport, judgeScreen, usePreferences } from './support/round';

// The window of the assistant against the real chatbot (RAG over the knowledge base, Gemini for the reply).
// Each test sends one question that reaches the model. Policy accuracy and latency were measured
// in the #118 rounds; these tests cover the window around a real reply. Keep the limit test last:
// it uses up the chat limit, which is per IP (RateLimiter::for('chat') in AppServiceProvider)
// and counted in the store that `cache.limiter` names in config/cache.php: with SQLite, files in
// this checkout's storage/framework/cache, so the counters outlive the round's database copy.
const AR = { fab: 'المساعد الذكي، Damascene Art', dialog: 'نافذة المساعد الذكي', input: 'اكتب سؤالك', send: 'إرسال' };
const EN = { fab: 'Smart assistant, Damascene Art', dialog: 'Smart assistant window', input: 'Write your question', send: 'Send' };
const QUESTION = 'كيف يتم الدفع والتوصيل؟ أجب بقائمة نقاط، وابدأ كل نقطة بعنوان قصير بخط عريض.';
const RATE_LIMITED = 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم أعد المحاولة.';
const LIMITED_QUESTION = 'ما هي أنواع الصدف التي تستخدمونها؟';

async function openDrawer(screen, copy) {
  await screen.getByRole('button', copy.fab).tap();
  const drawer = screen.getByRole('dialog', copy.dialog);
  await expect(drawer).toBeVisible();
  return drawer;
}

async function drawerText(browser): Promise<string> {
  return browser.evaluate(() => document.getElementById('assistant')?.innerText ?? '');
}

// List items and bold spans in the raw reply the service returned, read with the window's own
// Markdown subset (src/assistant/markdown.ts).
function markdownIn(reply: string) {
  return {
    items: reply.split('\n').filter((line) => /^\s*([-*•]|\d{1,3}[.)])\s+\S/.test(line)).length,
    bold: (reply.match(/\*\*[^*\n]+?\*\*/g) ?? []).length,
  };
}

// The same, as the drawer rendered them. Once a message is sent the drawer holds only the
// conversation: the suggestion list (also list items) is gone.
async function renderedIn(browser) {
  return browser.evaluate(() => {
    const drawer = document.getElementById('assistant');
    return { items: drawer?.querySelectorAll('li').length ?? 0, bold: drawer?.querySelectorAll('strong').length ?? 0 };
  });
}

// The page's own POST /api/chat, with an empty message. Laravel's limiter counts it before the
// request reaches the controller (ThrottleRequests::handleRequest), whose validation refuses it
// with 422, so it never reaches the chatbot service.
async function emptyMessageStatus(browser): Promise<number> {
  return browser.evaluate(async () => (await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ message: '', session_id: 'live-limit-probe' }),
  })).status);
}

test('an Arabic question gets a real formatted reply that stays after closing, reopening and reloading', { tags: ['live-model', 'case:chat-reply', 'case:chat-history', 'case:combo-digits'] }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(browser, 'customer', 'ar', 'light');
  await app.open('/faq');
  let drawer = await openDrawer(screen, AR);

  // The model formats only some replies, so the question asks for a list with bold labels.
  const input = drawer.getByLabel(AR.input);
  await input.fill(QUESTION);
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/chat', { timeout: 60_000 }),
    input.press('Enter'),
  ]);
  expect(response.status).toBe(200);
  const reply: string = (await response.json()).response;
  await expect(drawer.getByRole('button', AR.send)).toBeVisible({ timeout: 30_000 });

  const asked = markdownIn(reply);
  expect(asked.items).toBeGreaterThan(0);
  expect(asked.bold).toBeGreaterThan(0);
  expect(await renderedIn(browser)).toEqual(asked);
  const answered = await drawerText(browser);
  expect(answered).toContain(QUESTION);
  expect(answered).not.toContain('**');
  expect(answered).not.toMatch(/(^|\n)#{1,6} /);
  expect(answered).not.toMatch(ARABIC_INDIC_DIGITS);

  await drawer.getByRole('button', 'إغلاق').tap();
  await expect(drawer).toBeHidden();
  drawer = await openDrawer(screen, AR);
  expect(await drawerText(browser)).toBe(answered);

  await browser.reload();
  drawer = await openDrawer(screen, AR);
  await expect.poll(() => drawerText(browser)).toBe(answered);
  await judgeScreen(agent, "the assistant's reply in the chat window answers how payment and delivery work, in Arabic, as formatted text with no raw Markdown symbols");
  await app.screenshot('chat-reply-ar-light-1280');
});

test('an English question on a dark phone gets an English reply', { tags: ['live-model', 'case:combo-en', 'case:combo-dark', 'case:combo-mobile', 'case:combo-digits'] }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, 'customer', 'en', 'dark');
  await app.open('/faq');
  const drawer = await openDrawer(screen, EN);
  const input = drawer.getByLabel(EN.input);
  await input.fill('What is mother-of-pearl inlay, and how should I care for an inlaid box?');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/chat', { timeout: 60_000 }),
    input.press('Enter'),
  ]);
  expect(response.status).toBe(200);
  await expect(drawer.getByRole('button', EN.send)).toBeVisible({ timeout: 30_000 });

  expect(await browser.evaluate(() => document.getElementById('assistant')?.getAttribute('dir'))).toBe('ltr');
  // Dark, and easy to read: the window with the real reply, and the page behind it.
  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'a real reply' })).toEqual([]);
  expect(await drawerText(browser)).not.toMatch(ARABIC_INDIC_DIGITS);
  expect(await fitsViewport(browser)).toBe(true);
  await judgeScreen(agent, "the assistant's reply in the chat window is written in English and is about mother-of-pearl inlay or caring for an inlaid box");
  await app.screenshot('chat-reply-en-dark-390');
});

test('the real chat limit shows the usage-limit message, and resending gets an answer once the minute passes', { tags: ['case:chat-limit', 'case:chat-retry'] }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(browser, 'customer', 'ar', 'light');
  await app.open('/faq');
  const drawer = await openDrawer(screen, AR);

  // Use up this minute's limit without a model call.
  const statuses: number[] = [];
  while (!statuses.includes(429) && statuses.length < 40) statuses.push(await emptyMessageStatus(browser));
  expect(statuses.at(-1)).toBe(429);
  expect(statuses.slice(0, -1).every((status) => status === 422)).toBe(true);

  const input = drawer.getByLabel(AR.input);
  await input.fill(LIMITED_QUESTION);
  const [limited] = await Promise.all([browser.waitForResponse('**/api/chat'), input.press('Enter')]);
  expect(limited.status).toBe(429);
  expect((await limited.json()).error_code).toBe('rate_limited');
  // The failure is a toast outside the drawer (#255); the window says under the question that it did not arrive.
  await expect(screen.getByRole('alert').getByText(RATE_LIMITED)).toBeVisible();
  await expect(drawer.getByText(RATE_LIMITED)).toHaveCount(0);
  await expect(screen.getByText('يبدو أنك غير متصل بالإنترنت. أعد المحاولة.')).toHaveCount(0);
  const resend = drawer.getByRole('button', `لم يصل سؤالك. أرسله مرة ثانية: ${LIMITED_QUESTION}`);
  await expect(resend).toBeVisible();
  await app.screenshot('chat-rate-limited-ar-light-1280');

  // Wait for the limiter's window to pass. A refused request is not counted: handleRequest throws
  // before its hit(), so this polling does not extend the window.
  await expect.poll(() => emptyMessageStatus(browser), { timeout: 90_000, interval: 5000 }).toBe(422);
  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/chat', { timeout: 60_000 }),
    resend.tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect(drawer.getByRole('button', AR.send)).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByText(RATE_LIMITED)).toHaveCount(0);
  await expect(resend).toHaveCount(0);
  await expect(drawer.getByText(LIMITED_QUESTION)).toHaveCount(1);
});
