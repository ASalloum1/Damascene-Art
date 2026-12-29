import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { banner, cartLink, guestButton, searchButton, themeButton } from './support/header.ts';
import { still } from './support/still.ts';

// Below the width of a laptop the jasmine stands in the header with the cart and the tools (the owner, 28 and 29 Dec 2026).
// On a laptop it floats in the corner; chatbot.e2e.ts and reviews.e2e.ts check that.

const NAME = /^(المساعد الذكي، Damascene Art|Smart assistant, Damascene Art)$/;
const button = (screen: Screen) => screen.getByRole('banner').getByRole('button', NAME);
const sheet = (screen: Screen) => screen.getByRole('dialog', /^(نافذة المساعد الذكي|Smart assistant window)$/);
const HERE = /^(اسأل المساعد من هنا|Ask the assistant here)$/;
const here = (screen: Screen) => screen.getByText(HERE);
/** The language, from the next address that opens. */
const speak = (browser: Browser, language: 'ar' | 'en') => browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);

/** What is seen of the row: the free room before the seal and after the name, and how far the assistant stands from the tools. */
const room = (browser: Browser) => browser.evaluate(async () => {
  await document.fonts.ready;
  const rtl = document.documentElement.dir === 'rtl', head = document.querySelector('header.hr')!;
  const rect = (css: string) => { const one = head.querySelector(css); return one?.getClientRects().length ? one.getBoundingClientRect() : null; };
  const between = (one: DOMRect, next: DOMRect) => (rtl ? one.left - next.right : next.left - one.right);
  const house = rect('.hr-house')!, menu = rect('.hr-menu svg'), flower = rect('.hr-ask img'), tools = rect('.hr-tools')!;
  return {
    before: menu && between(menu, house), after: between(house, flower ?? tools), beside: flower && between(flower, tools),
    offCentre: Math.abs((house.left + house.right - document.documentElement.clientWidth) / 2),
  };
});

test('the store name stands in the middle between the menu and the assistant, which stands with the tools', async ({ app, browser, screen }) => {
  await app.open('/faq');
  for (const language of ['ar', 'en'] as const) {
    await speak(browser, language);
    await app.open('/faq');
    await expect(cartLink(screen)).toBeVisible();
    for (const width of [430, 500, 599, 600, 767, 768, 850, 901, 959]) {
      await browser.setViewport({ width, height: 844 });
      await still(browser);
      const { before, after, beside } = await room(browser), at = `${language} at ${width}px`;
      expect(Math.abs(before! - after), `${at}: ${before} before, ${after} after`).toBeLessThanOrEqual(3);
      expect(after, at).toBeGreaterThanOrEqual(8);
      expect(beside, at).toBeGreaterThanOrEqual(0);
      expect(beside, at).toBeLessThanOrEqual(16);
    }
    // With the three words in the row it is the middle of the page.
    for (const width of [960, 1280, 1440]) {
      await browser.setViewport({ width, height: 844 });
      await still(browser);
      expect((await room(browser)).offCentre, `${language} at ${width}px`).toBeLessThanOrEqual(1);
    }
  }
  // Where a request is written the assistant is not in the row, and the name is still in the middle of what is left.
  await browser.setViewport({ width: 901, height: 844 });
  await app.open('/custom-order');
  await expect(cartLink(screen)).toBeVisible();
  await still(browser);
  const { before, after, beside } = await room(browser);
  expect(beside).toBeNull();
  expect(Math.abs(before! - after), `${before} before, ${after} after`).toBeLessThanOrEqual(6);
});

test('Tab goes through the row in the order one sees', async ({ app, browser, screen }) => {
  await app.open('/faq');
  const menu = banner(screen).getByRole('button', /^(القائمة|Menu)$/);
  const home = banner(screen).getByRole('link', 'Damascene Art');
  for (const language of ['ar', 'en'] as const) {
    await speak(browser, language);
    await app.open('/faq');
    for (const width of [768, 959, 767]) {
      await browser.setViewport({ width, height: 844 });
      await expect(button(screen)).toHaveCount(1);
      await menu.focus();
      const tools = width >= 768 ? [themeButton(screen, 'dark'), searchButton(screen), guestButton(screen), cartLink(screen)] : [cartLink(screen)];
      for (const control of [home, button(screen), ...tools]) {
        await browser.keyboard.press('Tab');
        await expect(control).toBeFocused();
      }
    }
  }
});

test('below the width of a laptop the assistant stands in the header and nothing in the row touches', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ status: 200, json: { data: { items_count: 12, subtotal: 0, discount: 0, total: 0, product_carts: [] } } }));
  await app.open('/faq');
  const row = () => browser.evaluate(() => {
    const rect = (found: Element | Range) => { const { left, right, top, bottom, width, height } = found.getBoundingClientRect(); return { left, right, top, bottom, width, height }; };
    const head = document.querySelector('header.hr')!, name = document.createRange();
    name.selectNodeContents(head.querySelector('.hr-house span')!);
    // From the menu to the end of the row, in the order one reads.
    const menu = head.querySelector('.hr-menu')!, seal = head.querySelector('.hr-house img')!;
    const flower = head.querySelector('.hr-ask img')!, tools = head.querySelector('.hr-tools')!;
    const width = document.documentElement.clientWidth, parts = [menu, seal, name, flower, tools];
    const at = parts.map(rect), rtl = document.documentElement.dir === 'rtl';
    const gaps = at.slice(1).map((one, i) => Math.round(rtl ? at[i].left - one.right : one.left - at[i].right));
    const pressed = rect(head.querySelector('.hr-ask')!), number = rect(head.querySelector('.hd-bag b')!);
    return {
      gaps, betweenSealAndName: gaps[1], besideFlower: gaps[2],
      lines: name.getClientRects().length, number: head.querySelector('.hd-bag b')!.textContent, area: [pressed.width, pressed.height], floating: document.querySelectorAll('.ask-button').length,
      inside: at.every((one) => one.left >= 0 && one.right <= width && one.top >= 0 && one.bottom <= rect(head).bottom) && number.left >= 0 && number.right <= width, wider: document.documentElement.scrollWidth > width,
    };
  });
  for (const language of ['ar', 'en'] as const) {
    await speak(browser, language);
    await app.open('/faq');
    await expect(browser.locator('header .hd-bag b')).toHaveText('12', { timeout: 10_000 });
    for (const width of [320, 360, 390, 429, 430, 600, 767, 768, 959]) {
      await browser.setViewport({ width, height: 844 });
      await still(browser);
      const { gaps, betweenSealAndName, besideFlower, area, ...rest } = await row(), at = `${language} at ${width}px`;
      expect(rest, at).toEqual({ lines: 1, number: '12', floating: 0, inside: true, wider: false });
      // The menu's sign stands in the middle of its button, and the bag in the middle of its own: those two may meet their neighbours.
      expect(Math.min(...gaps), at).toBeGreaterThanOrEqual(0);
      expect(betweenSealAndName, at).toBeGreaterThanOrEqual(6);
      expect(besideFlower, at).toBeGreaterThanOrEqual(8);
      expect(area[0], at).toBeGreaterThanOrEqual(44);
      expect(area[1], at).toBeGreaterThanOrEqual(48);
    }
    // One pixel more and it floats again, and the header has none.
    await browser.setViewport({ width: 960, height: 844 });
    await expect(browser.locator('.ask-button')).toBeVisible();
    await expect(button(screen)).toHaveCount(0);
  }
});

test('one press in the header opens the assistant, and so does its line in the menu', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await button(screen).tap();
  await expect(sheet(screen)).toBeVisible({ timeout: 10_000 });
  await sheet(screen).getByRole('button', 'إغلاق').tap();
  await expect(sheet(screen)).toHaveCount(0);
  await expect(button(screen)).toBeFocused();

  // The focus never goes to a row that is out of sight: the header comes back with it.
  const row = () => browser.evaluate(() => { const { top, bottom } = document.querySelector('header.hr')!.getBoundingClientRect(); return bottom > 0 && top >= 0; });
  await browser.evaluate(() => { (document.activeElement as HTMLElement).blur(); scrollTo({ top: 900, behavior: 'instant' }); return null; });
  await expect.poll(row).toBe(false);
  await browser.evaluate(() => document.getElementById('assistant-button')!.focus({ preventScroll: true }));
  await expect(browser.locator('header.hr')).not.toHaveAttribute('data-away');
  await expect.poll(row).toBe(true);

  await screen.getByRole('banner').getByRole('button', 'القائمة').tap();
  const menu = screen.getByRole('dialog', 'القائمة');
  await menu.getByRole('button', 'اسأل المساعد').tap();
  await expect(sheet(screen)).toBeVisible();
  await expect(menu).toHaveCount(0);
});

test('a word under the flower says once where the assistant is, and lies over nothing', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await expect(button(screen)).toBeVisible({ timeout: 10_000 });
  await emptyCart(browser);
  await addProductToCart(browser, 'Wooden Box');
  // This page has no room for it.
  await expect(here(screen)).toHaveCount(0);
  for (const [language, path] of [['ar', '/'], ['ar', '/cart'], ['en', '/cart'], ['en', '/']] as const) {
    await speak(browser, language);
    await app.open(path);
    await expect(here(screen)).toBeVisible({ timeout: 10_000 });
    if (path === '/cart') await expect(screen.getByRole('main').getByRole('link', /Wooden Box/).first()).toBeVisible({ timeout: 10_000 });
    for (const width of [320, 390, 768]) {
      await browser.setViewport({ width, height: 844 });
      await still(browser);
      expect(await browser.evaluate(() => {
        const box = document.querySelector('.hr-here')!.getBoundingClientRect(), hits: string[] = [];
        // The letters of a title begin below the upper edge of their line, by more than a seventh of its height.
        const over = (one: DOMRect, above = 0) => one.width > 1 && one.left < box.right && box.left < one.right && one.top + one.height * above < box.bottom && box.top < one.bottom;
        const words = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT), range = document.createRange();
        while (words.nextNode()) { range.selectNodeContents(words.currentNode); if (words.currentNode.textContent!.trim() && [...range.getClientRects()].some((line) => over(line, 1 / 7))) hits.push(words.currentNode.textContent!.trim()); }
        for (const one of document.querySelectorAll('main :is(a, button, input), header :is(a, button)')) if (over(one.getBoundingClientRect())) hits.push(one.outerHTML.slice(0, 60));
        return { hits, inside: box.left >= 0 && box.right <= innerWidth };
      }), `${path} ${language} at ${width}px`).toEqual({ hits: [], inside: true });
    }
  }
  // It goes with the first scroll, and stays away: on this page and after a reload.
  await browser.setViewport({ width: 390, height: 844 });
  await browser.evaluate(() => { scrollTo({ top: 60, behavior: 'instant' }); return null; });
  await expect(here(screen)).toHaveCount(0);
  await app.open('/');
  await expect(button(screen)).toBeVisible({ timeout: 10_000 });
  await expect(here(screen)).toHaveCount(0);

  // Or with the first press, wherever it is.
  // From the top: the same address opens where it was left, and that scroll would count.
  await browser.evaluate(() => { localStorage.removeItem('damascene.assistant.told'); scrollTo({ top: 0, behavior: 'instant' }); return null; });
  await app.open('/');
  await expect(here(screen)).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('main').getByRole('heading', { level: 1 }).tap();
  await expect(here(screen)).toHaveCount(0);
  await browser.reload();
  await expect(button(screen)).toBeVisible({ timeout: 10_000 });
  await expect(here(screen)).toHaveCount(0);
  await emptyCart(browser);
});

test('on a phone the large buttons are as wide as their column', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await emptyCart(browser);
  await addProductToCart(browser, 'Wooden Box');
  /** What is left free at each side of a button inside the box that holds it. */
  const beside = (selector: string) => browser.evaluate((css: string) => {
    const one = document.querySelector<HTMLElement>(css);
    if (!one) return null;
    const column = one.parentElement!, style = getComputedStyle(column), box = column.getBoundingClientRect(), own = one.getBoundingClientRect();
    return [own.left - box.left - parseFloat(style.paddingLeft) - parseFloat(style.borderLeftWidth), box.right - own.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)].map(Math.round);
  }, selector);
  const wide = async (path: string, buttons: string[]) => { for (const one of buttons) await expect.poll(() => beside(one), { message: `${path}: ${one}`, timeout: 10_000 }).toEqual([0, 0]); };
  for (const language of ['ar', 'en'] as const) {
    await speak(browser, language);
    await app.open('/cart');
    await wide('/cart', ['.bill-in > .solid']);
    await app.open('/scene-editor');
    await wide('/scene-editor', ['.rm-go > .solid']);
    await app.open('/shop');
    await screen.getByRole('main').getByRole('link', /Wooden Box/).first().tap();
    await expect(browser).toHaveURL(/\/products\/\d+/);
    await expect(browser.locator('.buy-add')).toBeVisible({ timeout: 10_000 });
    // It shares its line with the heart: nothing lies between the two, and it reaches the edge of the column.
    await expect.poll(async () => Math.min(...(await beside('.buy-add'))!)).toBe(0);
  }
  await emptyCart(browser);
});

test('on a phone the button that signs in is as wide as its form', async ({ app, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  for (const path of ['/login', '/register']) {
    await app.open(path);
    await expect(browser.locator('.auth form .solid')).toBeVisible({ timeout: 10_000 });
    expect(await browser.evaluate(() => { const one = document.querySelector('.auth form .solid')!, field = document.querySelector('.auth form .field, .auth form input')!; return Math.round(one.getBoundingClientRect().width - field.getBoundingClientRect().width); }), path).toBeGreaterThanOrEqual(0);
  }
});
