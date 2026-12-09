import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ARABIC_INDIC_DIGITS, fitsViewport, judgeScreen, usePreferences } from './support/round';

// The chat drawer against the real chatbot (RAG over the knowledge base, Gemini for the reply).
// Each test sends one question that reaches the model. Policy accuracy and latency were measured
// in the #118 rounds; these tests cover the drawer around a real reply. Keep the limit test last:
// it uses up the per-IP chat limit, which Laravel keeps in the round database.
const AR = { fab: 'المساعد الذكي، Damascene Art', dialog: 'نافذة المساعد الذكي', input: 'رسالة إلى المساعد الذكي', send: 'إرسال' };
const EN = { fab: 'Smart assistant, Damascene Art', dialog: 'Smart assistant window', input: 'Message to the smart assistant', send: 'Send' };
const RATE_LIMITED = 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم حاول مجدداً.';

async function openDrawer(screen, copy) {
  await screen.getByRole('button', copy.fab).tap();
  const drawer = screen.getByRole('dialog', copy.dialog);
  await expect(drawer).toBeVisible();
  return drawer;
}

async function drawerText(browser): Promise<string> {
  return browser.evaluate(() => document.getElementById('chatbot-drawer')?.innerText ?? '');
}

// The page's own POST /api/chat, with an empty message: Laravel's limiter counts it, the
// validation refuses it with 422, and it never reaches the chatbot service.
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
  await app.open('/');
  let drawer = await openDrawer(screen, AR);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/chat', { timeout: 60_000 }),
    drawer.getByRole('button', 'كيف يتم الدفع والتوصيل؟').tap(),
  ]);
  expect(response.status).toBe(200);
  expect((await response.json()).response.length).toBeGreaterThan(0);
  await expect(drawer.getByRole('button', AR.send)).toBeVisible({ timeout: 30_000 });

  const answered = await drawerText(browser);
  expect(answered).toContain('كيف يتم الدفع والتوصيل؟');
  expect(answered).not.toContain('**');
  expect(answered).not.toMatch(/(^|\n)#{1,6} /);
  expect(answered).not.toMatch(ARABIC_INDIC_DIGITS);
  await judgeScreen(agent, "the assistant's reply in the chat window answers how payment and delivery work, in Arabic, as formatted text with no raw Markdown symbols");
  await app.screenshot('chat-reply-ar-light-1280');

  await drawer.getByRole('button', 'إغلاق').tap();
  await expect(drawer).toBeHidden();
  drawer = await openDrawer(screen, AR);
  expect(await drawerText(browser)).toBe(answered);

  await browser.reload();
  drawer = await openDrawer(screen, AR);
  await expect.poll(() => drawerText(browser)).toBe(answered);
});

test('an English question on a dark phone gets an English reply with 0-9 digits', { tags: ['live-model', 'case:combo-en', 'case:combo-dark', 'case:combo-mobile', 'case:combo-digits'] }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, 'customer', 'en', 'dark');
  await app.open('/');
  const drawer = await openDrawer(screen, EN);
  const input = drawer.getByLabel(EN.input);
  await input.fill('What is mother-of-pearl inlay, and how should I care for an inlaid box?');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/chat', { timeout: 60_000 }),
    input.press('Enter'),
  ]);
  expect(response.status).toBe(200);
  await expect(drawer.getByRole('button', EN.send)).toBeVisible({ timeout: 30_000 });

  const layout = await browser.evaluate(() => {
    const node = document.getElementById('chatbot-drawer');
    return { dir: node?.getAttribute('dir'), background: node ? getComputedStyle(node).backgroundColor : '' };
  });
  // Dark appearance: the drawer surface is the deep navy token (#111528).
  expect(layout).toEqual({ dir: 'ltr', background: 'rgb(17, 21, 40)' });
  expect(await drawerText(browser)).not.toMatch(ARABIC_INDIC_DIGITS);
  expect(await fitsViewport(browser)).toBe(true);
  await judgeScreen(agent, "the assistant's reply in the chat window is written in English and is about mother-of-pearl inlay or caring for an inlaid box");
  await app.screenshot('chat-reply-en-dark-390');
});

test('the real chat limit shows the usage-limit message, and its retry gets an answer once the minute passes', { tags: ['case:chat-limit', 'case:chat-retry'] }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(browser, 'customer', 'ar', 'light');
  await app.open('/');
  const drawer = await openDrawer(screen, AR);

  // Use up this minute's limit without a model call.
  const statuses: number[] = [];
  while (!statuses.includes(429) && statuses.length < 40) statuses.push(await emptyMessageStatus(browser));
  expect(statuses.at(-1)).toBe(429);
  expect(statuses.slice(0, -1).every((status) => status === 422)).toBe(true);

  const input = drawer.getByLabel(AR.input);
  await input.fill('ما هي أنواع الصدف التي تستخدمونها؟');
  const [limited] = await Promise.all([browser.waitForResponse('**/api/chat'), input.press('Enter')]);
  expect(limited.status).toBe(429);
  expect((await limited.json()).error_code).toBe('rate_limited');
  await expect(drawer.getByText(RATE_LIMITED)).toBeVisible();
  await expect(drawer.getByText('يبدو أنك غير متصل بالإنترنت. حاول مجدداً.')).toHaveCount(0);
  await app.screenshot('chat-rate-limited-ar-light-1280');

  // Wait for the limiter's window to pass: a 429 does not count against the next window.
  await expect.poll(() => emptyMessageStatus(browser), { timeout: 90_000, interval: 5000 }).toBe(422);
  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/chat', { timeout: 60_000 }),
    drawer.getByRole('button', 'إعادة المحاولة').tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect(drawer.getByRole('button', AR.send)).toBeVisible({ timeout: 30_000 });
  await expect(drawer.getByText(RATE_LIMITED)).toHaveCount(0);
  await expect(drawer.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(drawer.getByText('ما هي أنواع الصدف التي تستخدمونها؟')).toHaveCount(1);
});
