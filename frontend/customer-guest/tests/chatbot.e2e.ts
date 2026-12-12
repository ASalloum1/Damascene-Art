import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// The chat drawer against the real /api/chat proxy and the chatbot stand-in
// (scripts/chatbot-stand-in.js). Keep the usage-limit test last: it uses up
// the per-IP chat limit for the rest of the minute.

const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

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

test('a failed reply is a toast whose retry resends the message, which the thread marks not sent', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  const message = `[fail-once:${Date.now()}] مرحبا بكم`;

  await send(drawer, 'رسالة إلى المساعد الذكي', message);
  // #252 round 2 (owner): the failure is a toast with the retry, not a bubble in the thread.
  const toasts = screen.getByRole('alert');
  await expect(toasts.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toBeVisible();
  await expect(drawer.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toHaveCount(0);
  await expect(drawer.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  // The failed message stays in the thread, marked not sent.
  await expect(drawer.getByText(message)).toBeVisible();
  await expect(drawer.getByText('لم تُرسل')).toBeVisible();

  await toasts.getByRole('button', 'إعادة المحاولة').tap();

  await expect(drawer.getByText(`رد عربي 0: ${message}`)).toBeVisible();
  await expect(drawer.getByText(message)).toHaveCount(1);
  await expect(drawer.getByText('لم تُرسل')).toHaveCount(0);
  await expect(screen.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
});

test('a third failed attempt turns the retry toast into the service unavailable toast, not a banner in the drawer', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/');
  const drawer = await openChat(screen, 'المساعد الذكي، Damascene Art', 'نافذة المساعد الذكي');
  await expect(drawer.getByText('متاح لخدمتك على مدار الساعة')).toBeVisible();

  await send(drawer, 'رسالة إلى المساعد الذكي', '[provider-down] هل المنتج متوفر؟');
  const toasts = screen.getByRole('alert');
  await expect(toasts.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toBeVisible();
  await expect(screen.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeHidden();

  // Each retry goes through the toast; the second failure shows the same retry toast.
  await toasts.getByRole('button', 'إعادة المحاولة').tap();
  await expect(toasts.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await toasts.getByRole('button', 'إعادة المحاولة').tap();

  // #252 round 2 (owner): after the third failure the toast becomes «الخدمة غير متاحة»,
  // which replaces the in-drawer banner and offers no retry.
  await expect(toasts.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toBeVisible();
  await expect(screen.getByText('تعذّر الوصول إلى المساعد. حاول مجدداً.')).toHaveCount(0);
  await expect(screen.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(drawer.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً')).toHaveCount(0);
  await expect(drawer.getByText('لم تُرسل')).toBeVisible();
  // The header must not promise round-the-clock service while the service is down.
  await expect(drawer.getByText('متاح لخدمتك على مدار الساعة')).toHaveCount(0);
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
  await expect(screen.getByRole('alert').getByRole('button', 'Try again')).toBeVisible();
  await expect(drawer.getByText('Not sent')).toBeVisible();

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
