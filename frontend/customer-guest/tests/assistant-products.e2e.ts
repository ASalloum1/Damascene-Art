import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { ARABIC_INDIC_DIGITS } from './support/digits.ts';
import { pageLook } from './support/looks.ts';

// The products that the assistant shows (#199): the window, the real /api/chat with its search and its checks, and the
// chatbot stand-in in place of the models (scripts/chatbot-stand-in.js).

const WORDS = {
  ar: { button: 'المساعد الذكي، Damascene Art', window: 'نافذة المساعد الذكي', field: 'اكتب سؤالك' },
  en: { button: 'Smart assistant, Damascene Art', window: 'Smart assistant window', field: 'Write your question' },
};
type Language = keyof typeof WORDS;

async function usePreferences(browser: Browser, { language, theme }: { language: Language; theme: 'light' | 'dark' }) {
  await browser.addInitScript((prefs) => {
    localStorage.setItem('damascene.auth.customer.language.v1', prefs.language);
    localStorage.setItem('damascene.auth.customer.theme.v1', prefs.theme);
  }, { language, theme });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
}

async function openChat(screen: Screen, language: Language = 'ar') {
  await screen.getByRole('button', WORDS[language].button).tap();
  const drawer = screen.getByRole('dialog', WORDS[language].window);
  await expect(drawer).toBeVisible();
  return drawer;
}

async function send(drawer: Awaited<ReturnType<typeof openChat>>, text: string, language: Language = 'ar') {
  const input = drawer.getByLabel(WORDS[language].field);
  await input.fill(text);
  await input.press('Enter');
}

/** The products of all answers, as they stand in the window. */
const rowsOf = (browser: Browser) => browser.evaluate(() => [...document.querySelectorAll('#assistant ul.as-products li')].map((row) => {
  const box = row.getBoundingClientRect(), sheet = row.parentElement!.getBoundingClientRect();
  return {
    address: row.querySelector('a')?.getAttribute('href') ?? '',
    name: row.querySelector('a > span')?.firstChild?.textContent ?? '',
    reason: row.querySelector('small')?.textContent ?? '',
    price: row.querySelector('strong')?.firstChild?.textContent ?? '',
    // Nothing of a row is cut off by the sheet around it.
    whole: box.top >= sheet.top - 1 && box.bottom <= sheet.bottom + 1 && box.height > 80,
  };
}));

test('a wish is answered with products, and a press opens the product at the same price', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  let drawer = await openChat(screen);
  await send(drawer, 'بدي هدية [wish::]');

  await expect(drawer.getByText('هذه تليق بهدية هادئة.')).toBeVisible();
  await expect(drawer.getByText('مصنوع يدوياً')).toHaveCount(3);
  await expect.poll(async () => (await rowsOf(browser)).every(({ price }) => /^\$[\d,.]+$/.test(price))).toBe(true);
  const rows = await rowsOf(browser);
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    expect(row.address).toMatch(/^\/products\/\d+$/);
    expect(row.whole).toBe(true);
  }
  expect(ARABIC_INDIC_DIGITS.test(rows.map(({ price }) => price).join())).toBe(false);

  await drawer.getByRole('link', new RegExp(rows[1].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).tap();
  await expect.poll(() => browser.evaluate(() => location.pathname)).toBe(rows[1].address);
  await expect(screen.getByRole('heading', rows[1].name, { level: 1 })).toBeVisible();
  await expect(screen.getByRole('main').getByText(rows[1].price).first()).toBeVisible();

  // The conversation is kept, also when the page is loaded again, and its prices come from the shop.
  await browser.reload();
  drawer = await openChat(screen);
  await expect(drawer.getByText('مصنوع يدوياً')).toHaveCount(3);
  await expect.poll(async () => (await rowsOf(browser)).map(({ address, price }) => [address, price])).toEqual(rows.map(({ address, price }) => [address, price]));
  expect(await browser.evaluate(() => localStorage.getItem('damascene.chatbot.transcript') ?? '')).not.toContain('price');
});

test('a second question in the same message is answered under the products', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, 'بدي هدية، وكيف برجّعها؟ [wish::] [and-returns]');

  await expect(drawer.getByText('يمكنك إرجاع المنتج خلال 3 أيام من يوم الاستلام.')).toBeVisible();
  const order = await browser.evaluate(() => [...document.querySelectorAll('#assistant :is(.as-answer, .as-products)')].map((part) => part.className));
  expect(order).toEqual(['as-answer', 'as-products', 'as-answer']);
});

test('far below every price the shop names its lowest one and the way to a custom order', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  await send(drawer, 'بدي مراية بـ 5 دولار [wish:Mosaic Mirror:5]');

  // The mirror costs $95, and its category begins with a wooden box at $42 (CatalogSeeder).
  await expect(drawer.getByText(/أقل سعر في تصنيف «ديكور يدوي» هو \$42/)).toBeVisible();
  await expect(drawer.getByRole('link', 'طلب مخصص')).toHaveAttribute('href', /\/custom-order$/);
  expect(await rowsOf(browser)).toEqual([]);
});

test('when the product agent does not answer, the customer gets the way to the shop', async ({ app, browser, screen }) => {
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await app.open('/faq');
  const drawer = await openChat(screen, 'en');
  await send(drawer, 'I want a gift [wish::] [wish-down]', 'en');

  await expect(drawer.getByText(/I could not search the products right now/)).toBeVisible();
  await expect(drawer.getByRole('link', 'the shop page')).toHaveAttribute('href', /\/shop$/);
});

test('the products read well in English on a phone in the dark', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await app.open('/faq');
  const drawer = await openChat(screen, 'en');
  await send(drawer, 'I want a gift [wish::]', 'en');
  await expect(drawer.getByText('Made by hand')).toHaveCount(3);

  expect(lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where: 'the assistant' })).toEqual([]);
});

// A conversation longer than the window squeezes a part that may shrink, and a sheet that hid what stands over its edge
// kept one row of three.
test('a long conversation cuts no product off', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  for (const count of [3, 6]) {
    await send(drawer, 'بدي هدية [wish::]');
    await expect(drawer.getByText('مصنوع يدوياً')).toHaveCount(count);
  }
  expect((await rowsOf(browser)).map(({ whole }) => whole)).toEqual(Array(6).fill(true));
});

// What a locator cannot judge: that the rows read as a choice of products.
test('the products under an answer are easy to tell apart', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, { language: 'ar', theme: 'light' });
  await app.open('/faq');
  const drawer = await openChat(screen);
  for (const count of [3, 6]) {
    await send(drawer, 'بدي هدية [wish::]');
    await expect(drawer.getByText('مصنوع يدوياً')).toHaveCount(count);
  }
  await agent.assert(
    'Under the last answer of the assistant there is one light sheet with three rows. Each row shows the name of a product and its price in dollars, and in every row the name and the price are complete: nothing covers them and nothing cuts them off.',
    { vision: 'only', timeout: 120_000 },
  );
});
