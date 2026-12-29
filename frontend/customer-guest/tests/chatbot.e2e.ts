import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { STORE_CONTACT } from '../src/lib/contact';
import type { Screen } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { ARABIC_INDIC_DIGITS } from './support/digits.ts';
import { pageLook } from './support/looks.ts';
import { still } from './support/still.ts';
import { showVisitorWishlistToast, toasts } from './support/toast.ts';

// The window of the assistant against the real /api/chat proxy and the chatbot stand-in
// (scripts/chatbot-stand-in.js). Keep the usage-limit test last: it uses up
// the per-IP chat limit for the rest of the minute.

async function usePreferences(browser, { language, theme }) {
  await browser.addInitScript((prefs) => {
    localStorage.setItem('damascene.auth.customer.language.v1', prefs.language);
    localStorage.setItem('damascene.auth.customer.theme.v1', prefs.theme);
  }, { language, theme });
  // Replies appear at once instead of through the typewriter.
  await browser.emulateMedia({ reducedMotion: 'reduce' });
}

const WORDS = {
  ar: { button: 'المساعد الذكي، Damascene Art', window: 'نافذة المساعد الذكي', field: 'اكتب سؤالك' },
  en: { button: 'Smart assistant, Damascene Art', window: 'Smart assistant window', field: 'Write your question' },
};

/** Opens the assistant from its round button, which stands on every page but those with a form to finish. */
async function openChat(screen: Screen, language: 'ar' | 'en' = 'ar') {
  await screen.getByRole('button', WORDS[language].button).tap();
  const drawer = screen.getByRole('dialog', WORDS[language].window);
  await expect(drawer).toBeVisible();
  return drawer;
}

async function send(drawer, text: string, language: 'ar' | 'en' = 'ar') {
  const input = drawer.getByLabel(WORDS[language].field);
  await input.fill(text);
  await input.press('Enter');
}

test('an Arabic Markdown reply renders formatted, without raw markers or HTML', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await expect(drawer.getByRole('heading', 'ماذا تريد أن تعرف؟')).toBeVisible();

  await expect(drawer.getByRole('button', 'كيف يتم الدفع والتوصيل؟')).toBeVisible();
  await expect(drawer.getByText('هل تشحنون للسعودية؟')).toBeHidden();

  await send(drawer, '[markdown] كيف أدفع؟');

  await expect(drawer.getByRole('heading', 'طرق الدفع', { level: 3 })).toBeVisible();
  await expect(drawer.getByText('الدفع عند الاستلام')).toBeVisible();
  await expect(drawer.getByRole('listitem')).toHaveCount(2);
  await expect(drawer.getByRole('link', 'تصفح المتجر')).toHaveAttribute('href', 'http://127.0.0.1/products');
  // A link that leads elsewhere never reaches the customer (ADR 0067).
  await expect(drawer.getByText('ادفع من هنا')).toHaveCount(0);
  // The raw tag stays text: nothing is injected as HTML.
  await expect(drawer.getByText('<b>نص خام</b>', { exact: false })).toBeVisible();

  const formatting = await browser.evaluate(() => {
    const drawerNode = document.getElementById('assistant');
    return {
      text: drawerNode?.innerText ?? '',
      strong: drawerNode?.querySelector('strong')?.textContent ?? '',
      injected: drawerNode?.querySelectorAll('b').length ?? -1,
    };
  });
  expect(formatting.strong).toBe('الدفع عند الاستلام');
  expect(formatting.injected).toBe(0);
  expect(formatting.text).not.toContain('**');
  expect(formatting.text).not.toContain('## ');

  // The length is counted near its limit only, in digits 0-9 in Arabic too.
  const field = drawer.getByLabel(WORDS.ar.field);
  await field.fill('س'.repeat(400));
  await expect(drawer.getByText('400 / 500')).toHaveCount(0);
  await field.fill('س'.repeat(401));
  await expect(drawer.getByText('401 / 500')).toBeVisible();
  expect(ARABIC_INDIC_DIGITS.test(await drawer.textContent() ?? '')).toBe(false);
});

test('an answer is marked busy while it is written out, and no longer once it is whole', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  // What a screen reader is told of the answers: whether one is busy, and how much of it stands there.
  await browser.evaluate(() => {
    const seen: { busy: boolean; letters: number }[] = [];
    Object.assign(window, { __answers: seen });
    new MutationObserver(() => {
      const answer = document.querySelector('#assistant .as-answer');
      if (answer) seen.push({ busy: answer.getAttribute('aria-busy') === 'true', letters: answer.querySelector('p')?.textContent?.length ?? 0 });
    }).observe(document.getElementById('assistant')!, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  const question = 'كيف أعتني بصندوق مطعّم بالصدف '.repeat(5).trim(), whole = `رد عربي 0: ${question}`;
  await send(drawer, question);
  await expect(drawer.getByText(whole)).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.querySelectorAll('#assistant .as-answer[aria-busy]').length)).toBe(0);
  const seen = await browser.evaluate('window.__answers') as { busy: boolean; letters: number }[];
  const parts = seen.filter(({ letters }) => letters > 0 && letters < whole.length);
  expect(parts.length).toBeGreaterThan(5);
  expect(parts.filter(({ busy }) => !busy)).toEqual([]);
});

// The assistant knows no numbers: it writes {phone}, and the window puts the store's own line there (src/lib/contact.ts).
test("the store's phone, WhatsApp, email and Instagram in an answer are the ones of the site", async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await browser.emulateMedia({ reducedMotion: 'no-preference' }); // the answer is written letter by letter
  await app.open('/faq');
  const drawer = await openChat(screen);
  // Every letter that shows while the answer is being written.
  await browser.evaluate(() => {
    const seen: string[] = (window as unknown as { __said: string[] }).__said = [];
    new MutationObserver(() => { seen.push(document.querySelector<HTMLElement>('#assistant .as-answer')?.innerText ?? ''); })
      .observe(document.getElementById('assistant')!, { subtree: true, childList: true, characterData: true });
  });
  await send(drawer, '[contact] كيف أتواصل معكم؟');

  for (const { text, href } of Object.values(STORE_CONTACT)) {
    const line = drawer.getByRole('link', text);
    await expect(line).toHaveAttribute('href', href);
    // A page opens beside this one; a call and an email leave it where it is.
    if (href.startsWith('https:')) await expect(line).toHaveAttribute('target', '_blank');
    else expect(await line.getAttribute('target')).toBeNull();
  }
  const { said, crooked } = await browser.evaluate(() => ({
    said: (window as unknown as { __said: string[] }).__said,
    // In Arabic too the «+» stands left of the digits.
    crooked: [...document.querySelectorAll('#assistant .as-answer a bdi')].filter((one) => getComputedStyle(one).direction !== 'ltr').length,
  }));
  expect(said.length).toBeGreaterThan(5);
  expect(said.filter((words) => /[{}]/.test(words))).toEqual([]);
  expect(crooked).toBe(0);
});

// What a locator cannot judge about the bubbles. A plain question: the model takes the literal
// marks of the [markdown] reply for a fault.
test('the question and the answer are easy to read in the chat', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  // The phone width: the chat fills the picture, so the model sees its text large enough.
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, 'كيف أدفع؟');
  await expect(drawer.getByText('رد عربي 0: كيف أدفع؟')).toBeVisible();
  await agent.assert(
    'In the chat window, the question of the customer and the answer of the assistant are two separate bubbles, and the text in both is easy to read against its bubble.',
    { vision: 'only', timeout: 120_000 },
  );
});

// The owner, for this design (2026-12-28) as for the one before it (#252 round 6): as in WhatsApp, the
// customer's messages stand on the right and the assistant's on the left in Arabic and English alike,
// each with its pointed corner at the bottom on its own side.
for (const language of ['ar', 'en'] as const) {
  test(`in ${language} the customer's message stands right and the assistant's left, corners on their sides`, async ({ app, browser, screen }) => {
    await usePreferences(browser, { language, theme: 'light' });
    await app.open('/faq');
    const drawer = await openChat(screen, language);
    await send(drawer, language === 'ar' ? 'مرحبا' : 'Hello', language);
    await expect(drawer.getByText(language === 'ar' ? 'رد عربي 0: مرحبا' : 'English reply 0: Hello')).toBeVisible();

    const sides = await browser.evaluate(() => {
      const thread = document.querySelector('#assistant .as-thread')!;
      const { left, right } = thread.getBoundingClientRect(), { paddingLeft, paddingRight } = getComputedStyle(thread);
      const lane = { left: left + parseFloat(paddingLeft), right: right - parseFloat(paddingRight) };
      const look = (selector: string) => {
        const message = thread.querySelector(selector)!;
        const box = message.getBoundingClientRect(), style = getComputedStyle(message);
        return {
          gapRight: Math.round(lane.right - box.right),
          gapLeft: Math.round(box.left - lane.left),
          bottomRight: parseFloat(style.borderBottomRightRadius),
          bottomLeft: parseFloat(style.borderBottomLeftRadius),
        };
      };
      return { customer: look('.as-mine'), assistant: look('.as-answer') };
    });
    // The scroll bar may take a little of the right side.
    expect(Math.abs(sides.customer.gapRight)).toBeLessThanOrEqual(16);
    expect(sides.customer.gapLeft).toBeGreaterThan(100);
    expect(sides.customer.bottomRight).toBeLessThan(sides.customer.bottomLeft);
    // The jasmine stands beside the assistant's messages, at the edge.
    expect(sides.assistant.gapLeft).toBeLessThanOrEqual(40);
    expect(sides.assistant.gapRight).toBeGreaterThan(100);
    expect(sides.assistant.bottomLeft).toBeLessThan(sides.assistant.bottomRight);
  });
}

// #252 round 3 (owner): a failure is a toast that only informs (no chat toast has a button);
// the failed question stays in the conversation, with a button under it that sends it again.
const AR_NOT_SENT = 'لم يصل سؤالك. أرسله مرة ثانية';
const AR_RESEND = /^لم يصل سؤالك\. أرسله مرة ثانية: /;

test('a failed question is sent again from the button under it, also after the informing toast is closed', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  const message = `[fail-once:${Date.now()}] مرحبا بكم`;

  await send(drawer, message);
  const shown = toasts(screen);
  await expect(shown.getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toBeVisible();
  await expect(drawer.getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toHaveCount(0);
  await expect(screen.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(drawer.getByText(AR_NOT_SENT)).toBeVisible();

  // Closing the toast leaves the resend on the message.
  await shown.getByRole('button', 'إغلاق الإشعار').tap();
  await expect(screen.getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toHaveCount(0);

  // A real button: the keyboard resends it.
  await drawer.getByRole('button', AR_RESEND).press('Enter');

  await expect(drawer.getByText(`رد عربي 0: ${message}`)).toBeVisible();
  await expect(drawer.getByText(message)).toHaveCount(1);
  await expect(drawer.getByText(AR_NOT_SENT)).toHaveCount(0);
  await expect(drawer.getByRole('button', AR_RESEND)).toHaveCount(0);
});

for (const language of ['ar', 'en'] as const) {
  test('a refusal shows contacts on the first failure and a resend recovers in ' + language, async ({ app, browser, screen }) => {
    await usePreferences(browser, { language, theme: 'light' });
    await app.open('/faq');
    const drawer = await openChat(screen, language), ar = language === 'ar';
    const message = '[refuse-once:' + Date.now() + '] ' + (ar ? 'هل تشحنون؟' : 'Do you ship?');
    const down = toasts(screen).getByText(ar ? 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً' : 'The service is unavailable right now. Try again later.');
    const retry = toasts(screen).getByText(ar ? 'تعذّر الوصول إلى المساعد. أعد المحاولة.' : 'The assistant could not be reached. Try again.');
    const phone = drawer.getByRole('link', ar ? /^اتصل بنا/ : /^Call us/);
    const whatsapp = drawer.getByRole('link', ar ? 'راسلنا على واتساب' : 'Message us on WhatsApp');
    await send(drawer, message, language);
    await expect(down).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(phone).toBeVisible();
    await expect(phone).toHaveAttribute('href', STORE_CONTACT.phone.href);
    await expect(whatsapp).toBeVisible();
    await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\//);
    await expect(drawer.getByText(message)).toHaveCount(1);
    await drawer.getByRole('button', ar ? AR_RESEND : /^Your question did not arrive\. Send it again: /).tap();
    await expect(drawer.getByText((ar ? 'رد عربي 0: ' : 'English reply 0: ') + message)).toBeVisible();
    await expect(drawer.getByText(message)).toHaveCount(1);
    await expect(phone).toHaveCount(0);
    await expect(whatsapp).toHaveCount(0);
    await expect(down).toHaveCount(0);
    await send(drawer, '[provider-down] 1', language);
    await expect(retry).toBeVisible();
    await expect(down).toHaveCount(0);
  });
}

test('a refusal during the product step shows the same unavailable notice', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'en', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen, 'en');
  await send(drawer, '[wish:box:] [wish-refused] Show me a box', 'en');
  await expect(toasts(screen).getByText('The service is unavailable right now. Try again later.')).toBeVisible();
  await expect(drawer.getByRole('link', 'Message us on WhatsApp')).toBeVisible();
  await expect(drawer.getByRole('link', /^Call us/)).toBeVisible();
  expect(await drawer.textContent()).not.toMatch(/google|quota|credit|provider|429/i);
});

test('a third failed attempt says in a toast that the service is unavailable, and offers a person', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  const person = drawer.getByText('تفضّل أن تسأل شخصاً؟');

  await send(drawer, '[provider-down] هل المنتج متوفر؟');
  const shown = toasts(screen);
  await expect(shown.getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toBeVisible();
  await expect(screen.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeHidden();

  await expect(person).toHaveCount(0);

  // The second failure informs the same way.
  await drawer.getByRole('button', AR_RESEND).tap();
  await expect(drawer.getByRole('button', AR_RESEND)).toBeVisible();
  await expect(shown.getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toBeVisible();
  await drawer.getByRole('button', AR_RESEND).tap();

  await expect(shown.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeVisible();
  await expect(screen.getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toHaveCount(0);
  await expect(shown.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(drawer.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toHaveCount(0);
  await expect(drawer.getByText(AR_NOT_SENT)).toBeVisible();
  await expect(drawer.getByRole('button', AR_RESEND)).toBeVisible();
  // While nobody answers here, somebody does elsewhere.
  await expect(person).toBeVisible();
  await expect(drawer.getByRole('link', 'راسلنا على واتساب')).toHaveAttribute('href', /^https:\/\/wa\.me\//);
});

test('going offline is said in a toast and at the field until the connection returns', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);

  await browser.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(toasts(screen).getByText('أنت غير متصل بالإنترنت')).toBeVisible();
  // Beside the button it says why the question does not go.
  await expect(drawer.getByText('أنت غير متصل بالإنترنت')).toBeVisible();
  await send(drawer, 'هل يصل هذا؟');
  await expect(drawer.getByLabel(WORDS.ar.field)).toHaveValue('هل يصل هذا؟');

  await browser.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  await expect(screen.getByText('أنت غير متصل بالإنترنت')).toHaveCount(0);
  await drawer.getByLabel(WORDS.ar.field).press('Enter');
  await expect(drawer.getByText('رد عربي 0: هل يصل هذا؟')).toBeVisible();
});

test('clearing the conversation in another tab stops a pending answer here', async ({ app, browser, screen }) => {
  const held = Promise.withResolvers<void>();
  await browser.route('**/api/chat', async (route) => {
    await held.promise;
    await route.fulfill({ json: { response: 'جواب سابق' } });
  });
  await app.open('/faq');
  const drawer = await openChat(screen);
  try {
    await send(drawer, 'سؤال سابق');
    await expect(drawer.getByRole('button', 'أوقف الرد')).toBeVisible();
    await browser.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'damascene.chatbot.transcript', newValue: '[]' })));
    await expect(drawer.getByRole('button', 'إرسال')).toBeVisible();
    await expect(drawer.getByText('سؤال سابق')).toHaveCount(0);
  } finally { held.resolve(); }
});

test('a reply slower than 10 seconds shows the slow notice until it arrives', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  // The message reaches the real proxy and stand-in 11 s late, so the reply takes longer than 10 s.
  await browser.route('**/api/chat', async (route) => {
    if (route.request.method === 'POST') await new Promise((resolve) => setTimeout(resolve, 11_000));
    await route.continue();
  });
  await app.open('/faq');
  const drawer = await openChat(screen);
  const slow = /^يستغرق الرد وقتاً أطول من المعتاد/;

  await send(drawer, 'مرحبا ببطء');
  await expect(drawer.getByText(slow)).toBeHidden();
  await expect(drawer.getByText(slow)).toBeVisible({ timeout: 12_000 });
  await expect(drawer.getByText('رد عربي 0: مرحبا ببطء')).toBeVisible({ timeout: 10_000 });
  await expect(drawer.getByText(slow)).toHaveCount(0);
});

// The owner (2026-12-28, in place of #252 round 4): the assistant's button and its window stand on the left
// in both languages. A toast stands beside the window on a computer, and on a phone in a place of its own:
// it covers neither the conversation nor the way out.
async function boxes(browser: Browser) {
  await still(browser);
  return await browser.evaluate(() => {
    const rect = (el: Element | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const toast = document.querySelector('[role="region"] > :is([role="alert"], [role="status"])');
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      header: rect(document.querySelector('header.hr')),
      fab: rect(document.getElementById('assistant-button')),
      drawer: rect(document.getElementById('assistant')),
      close: rect(document.querySelector('#assistant .as-head button')),
      thread: rect(document.querySelector('#assistant .as-thread')),
      input: rect(document.querySelector('#assistant textarea')),
      toast: rect(toast),
      dismiss: rect(toast?.querySelector('button:last-of-type')),
    };
  });
}
type Box = { left: number; right: number; top: number; bottom: number } | null;

/** Both must be on the page: nothing can lie over what is not there. */
function overlaps(a: Box, b: Box) {
  if (!a || !b) throw new Error('One of the two is not on the page.');
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

for (const language of ['ar', 'en'] as const) {
  test(`on desktop in ${language} the assistant stands left, and a failure toast beside it`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 900 });
    await usePreferences(browser, { language, theme: 'light' });
    await app.open('/faq');
    const drawer = await openChat(screen, language);
    await send(drawer, '[provider-down] 1', language);
    await expect(toasts(screen).getByText(language === 'ar' ? 'تعذّر الوصول إلى المساعد. أعد المحاولة.' : 'The assistant could not be reached. Try again.')).toBeVisible();

    const b = await boxes(browser);
    expect(b.fab!.left).toBeLessThan(40);
    expect(b.drawer!.left).toBeLessThan(40);
    expect(b.drawer!.right).toBeLessThan(b.width / 2);
    expect(overlaps(b.toast, b.header)).toBe(false);
    expect(overlaps(b.toast, b.drawer)).toBe(false);
    expect(b.toast!.right).toBeLessThanOrEqual(b.width);
    expect(b.dismiss!.width).toBeGreaterThanOrEqual(32);
    expect(b.dismiss!.height).toBeGreaterThanOrEqual(32);
  });
}

test('on a phone the failure toast lies over neither the conversation nor its field, and clear of the button once the chat is closed', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'dark' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, '[provider-down] 1');
  await expect(toasts(screen).getByText('تعذّر الوصول إلى المساعد. أعد المحاولة.')).toBeVisible();

  const open = await boxes(browser);
  expect(open.drawer!.width).toBe(390);
  for (const part of [open.close, open.thread, open.input]) expect(overlaps(open.toast, part)).toBe(false);

  // Closing the chat takes its failure toast away; a visitor's wishlist heart shows another toast
  // to check the closed layout.
  await drawer.getByRole('button', 'إغلاق').tap();
  await expect(toasts(screen)).toHaveCount(0);
  await expect(await showVisitorWishlistToast(app, screen)).toBeVisible();
  const closed = await boxes(browser);
  expect(closed.toast!.top).toBeGreaterThanOrEqual(closed.header!.bottom);
  expect(overlaps(closed.toast, closed.fab)).toBe(false);
});

test('an English conversation stays English on a phone in dark mode, with digits 0-9', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await app.open('/faq');
  const drawer = await openChat(screen, 'en');

  await expect(drawer.getByRole('heading', 'What would you like to know?')).toBeVisible();
  await expect(drawer.getByRole('button', 'How do payment and delivery work?')).toBeVisible();

  await send(drawer, 'I like calm white mother-of-pearl', 'en');
  await expect(drawer.getByText('English reply 0: I like calm white mother-of-pearl')).toBeVisible();
  await send(drawer, 'OK', 'en');
  // The earlier turns travel with the message: the stand-in counts them.
  await expect(drawer.getByText('English reply 2: OK')).toBeVisible();
  await send(drawer, '[provider-down] 1', 'en');
  await expect(toasts(screen).getByText('The assistant could not be reached. Try again.')).toBeVisible();
  await expect(screen.getByRole('button', 'Try again')).toHaveCount(0);
  await expect(drawer.getByText('Your question did not arrive. Send it again')).toBeVisible();
  await expect(drawer.getByRole('button', /^Your question did not arrive\. Send it again: /)).toBeVisible();

  // What reads badly in this language and theme, the window and the page behind it, and a page wider than the phone.
  // Only the toast is a light area on dark, by design.
  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'the assistant' })).toEqual(['the assistant: light area, toast']);
  const layout = await browser.evaluate(() => {
    const node = document.getElementById('assistant')!;
    return { dir: node.getAttribute('dir'), width: node.getBoundingClientRect().width, text: node.innerText };
  });
  expect(layout.dir).toBe('ltr');
  expect(layout.width).toBe(390);
  expect(layout.text).toContain('English reply 2: OK');
  expect(ARABIC_INDIC_DIGITS.test(layout.text)).toBe(false);
});

// #179: on a low screen the window used to reach above the header, and its close button left the page.
for (const height of [720, 480]) {
  test(`on a desktop screen ${height}px high the chat keeps its close button, its greeting and its field in view`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1280, height });
    await usePreferences(browser, { language: 'ar', theme: 'light' });
    await app.open('/faq');
    const drawer = await openChat(screen);

    const b = await boxes(browser);
    for (const part of [b.close, b.input]) {
      expect(part!.top).toBeGreaterThanOrEqual(0);
      expect(part!.bottom).toBeLessThanOrEqual(height);
    }
    // The greeting starts inside its scrolling part, so nothing above it is cut off for good.
    const greeting = await browser.evaluate(() => {
      const thread = document.querySelector('#assistant .as-thread')!, first = thread.querySelector('.as-hello')!;
      return { scrolled: thread.scrollTop, fromTop: first.getBoundingClientRect().top - thread.getBoundingClientRect().top, room: thread.clientHeight };
    });
    expect(greeting.scrolled).toBe(0);
    expect(greeting.fromTop).toBeGreaterThanOrEqual(0);
    // Room to read in: a few lines, however low the screen is.
    expect(greeting.room).toBeGreaterThan(150);
    await drawer.getByRole('button', 'إغلاق').tap();
    await expect(screen.getByRole('dialog', WORDS.ar.window)).toHaveCount(0);
  });
}

test('the chat limit shows a usage-limit message, not offline', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);

  // Use up this minute's limit through the same proxy the drawer calls.
  const statuses = await browser.evaluate(async () => {
    const seen = [];
    for (let attempt = 0; attempt < 70 && !seen.includes(429); attempt += 1) {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ message: 'مرحبا', session_id: 'limit-probe' }),
      });
      seen.push(response.status);
    }
    return seen;
  });
  expect(statuses).toContain(429);

  await send(drawer, 'سؤال بعد بلوغ الحد');

  await expect(toasts(screen).getByText('وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم أعد المحاولة.')).toBeVisible();
  await expect(drawer.getByText('وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم أعد المحاولة.')).toHaveCount(0);
  await expect(screen.getByText('يبدو أنك غير متصل بالإنترنت. أعد المحاولة.')).toBeHidden();
  await expect(screen.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeHidden();
});
