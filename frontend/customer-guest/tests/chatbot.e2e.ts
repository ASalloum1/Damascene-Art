import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ARABIC_INDIC_DIGITS } from './support/digits.ts';
import { showVisitorWishlistToast, VISITOR_WISHLIST_TOAST } from './support/toast.ts';

// The chat drawer against the real /api/chat proxy and the chatbot stand-in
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

async function openChat(screen, fabName, dialogName) {
  await screen.getByRole('button', fabName).tap();
  const drawer = screen.getByRole('dialog', dialogName);
  await expect(drawer).toBeVisible();
  return drawer;
}

async function send(drawer, label, text) {
  const input = drawer.getByLabel(label);
  await input.fill(text);
  await input.press('Enter');
}

test('an Arabic Markdown reply renders formatted, without raw markers or HTML', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  // #179: the store has one name, also inside an Arabic sentence.
  await expect(drawer.getByRole('heading', 'أهلاً بك في Damascene Art')).toBeVisible();

  await expect(drawer.getByRole('button', 'كيف يتم الدفع والتوصيل؟')).toBeVisible();
  await expect(drawer.getByText('هل تشحنون للسعودية؟')).toBeHidden();

  await send(drawer, 'رسالة إلى المساعد الذكي', '[markdown] كيف أدفع؟');

  await expect(drawer.getByRole('heading', 'طرق الدفع', { level: 3 })).toBeVisible();
  await expect(drawer.getByText('الدفع عند الاستلام')).toBeVisible();
  await expect(drawer.getByRole('listitem')).toHaveCount(2);
  await expect(drawer.getByRole('link', 'تصفح المتجر')).toHaveAttribute('href', 'https://example.com/shop');
  // The raw tag stays text: nothing is injected as HTML.
  await expect(drawer.getByText('<b>نص خام</b>', { exact: false })).toBeVisible();

  const formatting = await browser.evaluate(() => {
    const drawerNode = document.getElementById('chatbot-drawer');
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
  // Counter and reply digits stay 0-9 in Arabic too.
  expect(formatting.text).toContain('0/500');
  expect(ARABIC_INDIC_DIGITS.test(formatting.text)).toBe(false);
});

// What a locator cannot judge about the bubbles. A plain question: the model takes the literal
// marks of the [markdown] reply for a fault.
test('the question and the answer are easy to read in the chat', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  // The phone width: the chat fills the picture, so the model sees its text large enough.
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  await send(drawer, 'رسالة إلى المساعد الذكي', 'كيف أدفع؟');
  await expect(drawer.getByText('رد عربي 0: كيف أدفع؟')).toBeVisible();
  await agent.assert(
    'In the chat window, the question of the customer and the answer of the assistant are two separate bubbles, and the text in both is easy to read against its bubble.',
    { vision: 'only', timeout: 120_000 },
  );
});

// #252 round 6 (owner): as in WhatsApp, the customer's messages sit on the right and the
// assistant's on the left in Arabic and English alike, each with its flat corner (the tail) at
// the bottom on its own side.
for (const language of ['ar', 'en'] as const) {
  test(`in ${language} the customer's bubble sits right and the assistant's left, tails on their sides`, async ({ app, browser, screen }) => {
    await usePreferences(browser, { language, theme: 'light' });
    await app.open('/');
    const ar = language === 'ar';
    const drawer = await openChat(
      screen,
      ar ? 'المساعد الذكي، Damascene Art' : 'Smart assistant, Damascene Art',
      ar ? 'نافذة المساعد الذكي' : 'Smart assistant window',
    );
    await send(drawer, ar ? 'رسالة إلى المساعد الذكي' : 'Message to the smart assistant', ar ? 'مرحبا' : 'Hello');
    await expect.poll(() => browser.evaluate(() => document.querySelectorAll('#chatbot-drawer [class*="rowAssistant"] [class*="bubble"]').length)).toBeGreaterThan(0);

    const sides = await browser.evaluate(() => {
      const drawerNode = document.getElementById('chatbot-drawer');
      const look = (selector: string) => {
        const bubble = drawerNode?.querySelector(selector);
        const row = bubble?.closest('[class*="row"]');
        if (!bubble || !row) return null;
        const box = bubble.getBoundingClientRect();
        const lane = row.getBoundingClientRect();
        const style = getComputedStyle(bubble);
        return {
          gapRight: Math.round(lane.right - box.right),
          gapLeft: Math.round(box.left - lane.left),
          bottomRight: parseFloat(style.borderBottomRightRadius),
          bottomLeft: parseFloat(style.borderBottomLeftRadius),
        };
      };
      return {
        user: look('[class*="rowUser"] [class*="bubble"]'),
        assistant: look('[class*="rowAssistant"] [class*="bubble"]'),
      };
    });
    expect(sides.user?.gapRight).toBeLessThanOrEqual(1);
    expect(sides.user?.gapLeft).toBeGreaterThan(20);
    expect(sides.user!.bottomRight).toBeLessThan(sides.user!.bottomLeft);
    expect(sides.assistant?.gapLeft).toBeLessThanOrEqual(1);
    expect(sides.assistant!.bottomLeft).toBeLessThan(sides.assistant!.bottomRight);
  });
}

// #252 round 3 (owner): a failure is a toast that only informs (no chat toast has a button);
// the failed message stays in the thread and is itself the resend button, as in WhatsApp.
const AR_NOT_SENT = 'لم تُرسل · اضغط لإعادة الإرسال';
const AR_RESEND = /^إعادة إرسال الرسالة التي لم تُرسل: /;

test('a failed message is resent by pressing it, also after the informing toast is closed', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  const message = `[fail-once:${Date.now()}] مرحبا بكم`;

  await send(drawer, 'رسالة إلى المساعد الذكي', message);
  const toasts = screen.getByRole('alert');
  await expect(toasts.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toBeVisible();
  await expect(drawer.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toHaveCount(0);
  await expect(screen.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(drawer.getByText(AR_NOT_SENT)).toBeVisible();

  // Closing the toast leaves the resend on the message.
  await toasts.getByRole('button', 'إخفاء التنبيه').tap();
  await expect(screen.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toHaveCount(0);

  // A real button: the keyboard resends it.
  await drawer.getByRole('button', AR_RESEND).press('Enter');

  await expect(drawer.getByText(`رد عربي 0: ${message}`)).toBeVisible();
  await expect(drawer.getByText(message)).toHaveCount(1);
  await expect(drawer.getByText(AR_NOT_SENT)).toHaveCount(0);
  await expect(drawer.getByRole('button', AR_RESEND)).toHaveCount(0);
});

test('a third failed attempt shows the service unavailable toast, not a banner in the drawer', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  await expect(drawer.getByText('متاح لخدمتك على مدار الساعة')).toBeVisible();

  await send(drawer, 'رسالة إلى المساعد الذكي', '[provider-down] هل المنتج متوفر؟');
  const toasts = screen.getByRole('alert');
  await expect(toasts.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toBeVisible();
  await expect(screen.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeHidden();

  // Each resend is a tap on the failed message; the second failure informs the same way.
  await drawer.getByRole('button', AR_RESEND).tap();
  await expect(drawer.getByRole('button', AR_RESEND)).toBeVisible();
  await expect(toasts.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toBeVisible();
  await drawer.getByRole('button', AR_RESEND).tap();

  await expect(toasts.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeVisible();
  await expect(screen.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toHaveCount(0);
  await expect(toasts.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(drawer.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toHaveCount(0);
  await expect(drawer.getByText(AR_NOT_SENT)).toBeVisible();
  await expect(drawer.getByRole('button', AR_RESEND)).toBeVisible();
  // The header must not promise round-the-clock service while the service is down.
  await expect(drawer.getByText('متاح لخدمتك على مدار الساعة')).toHaveCount(0);
});

test('going offline shows a toast until the connection returns, not a bar in the drawer', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');

  await browser.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    window.dispatchEvent(new Event('offline'));
  });
  await expect(screen.getByRole('alert').getByText('أنت غير متصل بالإنترنت')).toBeVisible();
  await expect(drawer.getByText('أنت غير متصل بالإنترنت')).toHaveCount(0);

  await browser.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  await expect(screen.getByText('أنت غير متصل بالإنترنت')).toHaveCount(0);
});

test('a reply slower than 10 seconds shows the slow notice until it arrives', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  // The message reaches the real proxy and stand-in 11 s late, so the reply takes longer than 10 s.
  await browser.route('**/api/chat', async (route) => {
    if (route.request.method === 'POST') await new Promise((resolve) => setTimeout(resolve, 11_000));
    await route.continue();
  });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  const slow = /^يستغرق الرد وقتاً أطول من المعتاد/;

  await send(drawer, 'رسالة إلى المساعد الذكي', 'مرحبا ببطء');
  await expect(drawer.getByText(slow)).toBeHidden();
  await expect(drawer.getByText(slow)).toBeVisible({ timeout: 12_000 });
  await expect(drawer.getByText('رد عربي 0: مرحبا ببطء')).toBeVisible({ timeout: 10_000 });
  await expect(drawer.getByText(slow)).toHaveCount(0);
});

// #252 round 4 (owner): on desktop the chat sits bottom-right and toasts bottom-left in both
// languages; on a phone the toast sits just below the header, clear of the FAB and the input.
async function boxes(browser) {
  return browser.evaluate(() => {
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const toast = document.querySelector('[role="alert"]');
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      header: rect(document.querySelector('header[role="banner"]')),
      fab: rect(document.getElementById('chatbot-fab')),
      drawer: rect(document.getElementById('chatbot-drawer')),
      input: rect(document.querySelector('#chatbot-drawer textarea')),
      toast: rect(toast),
      dismiss: rect(toast?.querySelector('button:last-of-type') ?? null),
    };
  });
}

const overlaps = (a, b) => Boolean(a && b) && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

for (const language of ['ar', 'en'] as const) {
  test(`on desktop in ${language} the chat sits bottom-right and a failure toast bottom-left`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 900 });
    await usePreferences(browser, { language, theme: 'light' });
    await app.open('/');
    const ar = language === 'ar';
    const drawer = await openChat(screen, ar ? 'المساعد الذكي، Damascene Art' : 'Smart assistant, Damascene Art', ar ? 'نافذة المساعد الذكي' : 'Smart assistant window');
    await send(drawer, ar ? 'رسالة إلى المساعد الذكي' : 'Message to the smart assistant', '[provider-down] 1');
    await expect(screen.getByRole('alert').getByText(ar ? 'تعذّر الوصول إلى المساعد. حاول مجدداً.' : 'The assistant could not be reached. Please try again.')).toBeVisible();
    await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));

    const b = await boxes(browser);
    expect(b.width - b.drawer.right).toBeLessThan(40);
    expect(b.width - b.fab.right).toBeLessThan(40);
    expect(b.toast.left).toBeLessThan(40);
    expect(b.height - b.toast.bottom).toBeLessThan(40);
    expect(overlaps(b.toast, b.header)).toBe(false);
    expect(overlaps(b.toast, b.drawer)).toBe(false);
    expect(b.dismiss.width).toBeGreaterThanOrEqual(32);
    expect(b.dismiss.height).toBeGreaterThanOrEqual(32);
  });
}

test('on a phone the failure toast sits below the header, clear of the chat input and button', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'dark' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  await send(drawer, 'رسالة إلى المساعد الذكي', '[provider-down] 1');
  await expect(screen.getByRole('alert').getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toBeVisible();
  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));

  const open = await boxes(browser);
  expect(open.toast.top).toBeGreaterThanOrEqual(68);
  expect(overlaps(open.toast, open.input)).toBe(false);

  // Closing the chat takes its failure toast away; a visitor's wishlist heart shows another toast
  // to check the closed layout.
  await drawer.getByRole('button', 'إغلاق').tap();
  await expect(screen.getByRole('alert')).toHaveCount(0);
  await showVisitorWishlistToast(app, screen);
  await expect(screen.getByRole('alert').getByText(VISITOR_WISHLIST_TOAST)).toBeVisible();
  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  const closed = await boxes(browser);
  expect(closed.toast.top).toBeGreaterThanOrEqual(closed.header.bottom);
  expect(overlaps(closed.toast, closed.fab)).toBe(false);
});

test('an English conversation stays English on a phone in dark mode, with digits 0-9', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await app.open('/');
  const drawer = await openChat(screen, 'Smart assistant, Damascene Art', 'Smart assistant window');

  await expect(drawer.getByRole('heading', 'Welcome to Damascene Art')).toBeVisible();
  await expect(drawer.getByRole('button', 'How do payment and delivery work?')).toBeVisible();
  await expect(drawer.getByText('0/500')).toBeVisible();

  await send(drawer, 'Message to the smart assistant', 'I like calm white mother-of-pearl');
  await expect(drawer.getByText('English reply 0: I like calm white mother-of-pearl')).toBeVisible();
  await send(drawer, 'Message to the smart assistant', 'OK');
  // The earlier turns travel with the message: the stand-in counts them.
  await expect(drawer.getByText('English reply 2: OK')).toBeVisible();
  await send(drawer, 'Message to the smart assistant', '[provider-down] 1');
  await expect(screen.getByRole('alert').getByText('The assistant could not be reached. Please try again.')).toBeVisible();
  await expect(screen.getByRole('button', 'Try again')).toHaveCount(0);
  await expect(drawer.getByText('Not sent · Tap to resend')).toBeVisible();
  await expect(drawer.getByRole('button', /^Resend the unsent message: /)).toBeVisible();

  const layout = await browser.evaluate(() => {
    const node = document.getElementById('chatbot-drawer');
    const box = node?.getBoundingClientRect();
    return {
      dir: node?.getAttribute('dir'),
      background: node ? getComputedStyle(node).backgroundColor : '',
      width: box?.width ?? 0,
      text: node?.innerText ?? '',
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(layout.dir).toBe('ltr');
  // Dark appearance: the drawer surface is the deep navy token (#111528).
  expect(layout.background).toBe('rgb(17, 21, 40)');
  expect(layout.width).toBe(390);
  expect(layout.overflow).toBe(false);
  expect(ARABIC_INDIC_DIGITS.test(layout.text)).toBe(false);
});

test('in English on desktop the drawer opens beside its button', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'en', theme: 'light' });
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await openChat(screen, 'Smart assistant, Damascene Art', 'Smart assistant window');

  const sides = await browser.evaluate(() => {
    const middle = window.innerWidth / 2;
    const side = (node) => {
      const box = node.getBoundingClientRect();
      return box.left + box.width / 2 > middle ? 'right' : 'left';
    };
    return {
      fab: side(document.getElementById('chatbot-fab')),
      drawer: side(document.getElementById('chatbot-drawer')),
    };
  });
  // Left-to-right reading ends on the right, where both belong.
  expect(sides).toEqual({ fab: 'right', drawer: 'right' });
});

// #179: on a low screen the window used to reach above the header, and its close button left the page.
for (const height of [720, 480]) {
  test(`on a desktop screen ${height}px high the chat opens below the header with its close button in view`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1280, height });
    await usePreferences(browser, { language: 'ar', theme: 'light' });
    await app.open('/');
    const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
    await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));

    const b = await boxes(browser);
    expect(b.drawer.top).toBeGreaterThanOrEqual(b.header.bottom);
    expect(b.drawer.bottom).toBeLessThanOrEqual(b.fab.top);
    // The greeting starts inside its scrolling part, so nothing above it is cut off for good.
    const greeting = await browser.evaluate(() => {
      const icon = document.querySelector('#chatbot-drawer [class*="medallion"]')!;
      const part = icon.parentElement!;
      const { top, height: size } = icon.getBoundingClientRect();
      return { fromTop: top - part.getBoundingClientRect().top + part.scrollTop, size };
    });
    expect(greeting.fromTop).toBeGreaterThanOrEqual(0);
    expect(greeting.size).toBe(56);
    await drawer.getByRole('button', 'إغلاق').tap();
    await expect(screen.getByRole('dialog', 'نافذة المساعد الذكي')).toHaveCount(0);
  });
}

test('the chat limit shows a usage-limit message, not offline', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');

  // Use up this minute's limit through the same proxy the drawer calls.
  const statuses = await browser.evaluate(async () => {
    const seen = [];
    for (let attempt = 0; attempt < 40 && !seen.includes(429); attempt += 1) {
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

  await send(drawer, 'رسالة إلى المساعد الذكي', 'سؤال بعد بلوغ الحد');

  await expect(screen.getByRole('alert').getByText('وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم حاول مجدداً.')).toBeVisible();
  await expect(drawer.getByText('وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم حاول مجدداً.')).toHaveCount(0);
  await expect(screen.getByText('يبدو أنك غير متصل بالإنترنت. حاول مجدداً.')).toBeHidden();
  await expect(screen.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeHidden();
});
