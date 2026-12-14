import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #160 design captures, store-manager dashboard: reference (prototype) then app for each state.
// Run it as README.md in this folder says: the prototypes serve from their pinned commits outside the
// repository; the app side comes from the E2E stack. Each screenshot is named `<pair>--ref` or `<pair>--app`;
// compose.py joins them side by side (reference left, app right).

const IMG = process.env.C160_PROTO_IMG ?? 'http://127.0.0.1:47160';
const PH = process.env.C160_PROTO_PH ?? 'http://127.0.0.1:47161';
type Lang = 'ar' | 'en';
type Theme = 'light' | 'dark';

async function settle(browser) {
  await browser.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((image) => (image.complete ? null : image.decode().catch(() => null))));
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
}

async function shot({ app, browser }, name: string) {
  await settle(browser);
  await app.screenshot(name);
}

/** Opens a prototype page and applies its role, language and theme switches (prototype-only controls). */
async function openPrototype({ app, browser, screen }, url: string, lang: Lang, theme: Theme, role?: string) {
  await app.open(url);
  await expect(screen.getByRole('combobox', 'الدور الحالي')).toBeVisible({ timeout: 30_000 });
  if (role) {
    await browser.evaluate((value: string) => {
      const select = document.querySelector('select[aria-label="الدور الحالي"]') as HTMLSelectElement;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, role);
  }
  if (lang === 'en') await screen.getByRole('button', 'التبديل إلى الإنكليزية').tap();
  if (theme === 'dark') await screen.getByRole('button', lang === 'en' ? 'Toggle light/dark theme' : 'تبديل المظهر الفاتح والداكن').tap();
}

async function openApp({ app, browser, screen }, lang: Lang, theme: Theme, navItem: { ar: string; en: string }) {
  await app.open('/store/');
  await browser.evaluate(([language, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', language);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [lang, theme]);
  await browser.reload();
  const navigation = screen.getByRole('navigation', lang === 'en' ? 'Main navigation' : 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', navItem[lang])).toBeVisible({ timeout: 20_000 });
  await navigation.getByRole('button', navItem[lang]).tap();
  return screen.getByRole('main');
}

const PRODUCTS = { ar: 'إدارة المنتجات', en: 'Products' };
const T = (lang: Lang, ar: any, en: any) => (lang === 'en' ? en : ar);

async function catalogPairs(ctx, role: 'branch' | 'online', prefix: string) {
  const { browser, screen } = ctx;
  for (const [lang, theme] of [['ar', 'light'], ['en', 'dark']] as [Lang, Theme][]) {
    const name = `${prefix}-${lang}-${theme}`;
    await browser.setViewport({ width: 1440, height: 900 });

    // Table.
    await openPrototype(ctx, `${IMG}/?prototype=product-management&section=products`, lang, theme, role);
    await shot(ctx, `${name}-table--ref`);
    // Single-product label window from the first row's menu.
    await screen.getByRole('main').getByRole('button', T(lang, 'خيارات', 'Actions')).first().tap();
    await screen.getByRole('menuitem', T(lang, 'طباعة ملصقات QR', 'Print QR Labels')).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-single--ref`);
    await browser.keyboard.press('Escape');
    // Batch window: the prototype starts with two products selected.
    await screen.getByRole('main').getByRole('button', T(lang, /مراجعة وطباعة/, /Review & Print/)).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-batch--ref`);
    await browser.keyboard.press('Escape');
    // Details of the first product (a multi-photo card).
    await screen.getByRole('main').getByRole('row').nth(1).getByRole('button').first().tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-details--ref`);
    await browser.keyboard.press('Escape');
    await screen.getByRole('main').getByRole('button', T(lang, 'عرض الشبكة', 'Grid view')).tap();
    await shot(ctx, `${name}-grid--ref`);

    const main = await openApp(ctx, lang, theme, PRODUCTS);
    await expect(main.getByRole('row').nth(1)).toBeVisible({ timeout: 15_000 });
    await shot(ctx, `${name}-table--app`);
    const search = main.getByLabel(T(lang, 'بحث عن منتج أو رمز QR...', 'Search name or QR...'));
    await search.fill('Mosaic Mirror');
    await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', T(lang, 'خيارات', 'Options')).tap();
    await screen.getByRole('menuitem', T(lang, 'طباعة ملصقات QR', 'Print QR Labels')).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-single--app`);
    await browser.keyboard.press('Escape');
    for (const product of ['Mosaic Mirror', 'Wooden Box']) {
      await search.fill(product);
      await main.getByRole('row').filter({ hasText: product }).getByRole('button', T(lang, `تحديد ملصق QR للصنف ${product}`, `Select QR label for ${product}`)).tap();
    }
    await search.fill('');
    await main.getByRole('button', T(lang, 'مراجعة وطباعة (2)', 'Review & Print (2)')).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-batch--app`);
    await browser.keyboard.press('Escape');
    await main.getByRole('button', T(lang, 'إلغاء تحديد الكل', 'Clear selection')).tap();
    await search.fill('Copper Tray');
    await main.getByRole('row').filter({ hasText: 'Copper Tray' }).getByRole('button', /Copper Tray/).first().tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-details--app`);
    await browser.keyboard.press('Escape');
    await search.fill('');
    await main.getByRole('button', T(lang, 'عرض الشبكة', 'Grid view')).tap();
    await shot(ctx, `${name}-grid--app`);
  }

  // Phone, Arabic light: each side opens at desktop width, then narrows (the app's sidebar is a drawer there).
  await browser.setViewport({ width: 1440, height: 900 });
  await openPrototype(ctx, `${IMG}/?prototype=product-management&section=products`, 'ar', 'light', role);
  await browser.setViewport({ width: 390, height: 844 });
  await shot(ctx, `${prefix}-ar-light-phone--ref`);
  await browser.setViewport({ width: 1440, height: 900 });
  await openApp(ctx, 'ar', 'light', PRODUCTS);
  await browser.setViewport({ width: 390, height: 844 });
  await shot(ctx, `${prefix}-ar-light-phone--app`);
}

test('capture #160 branch catalog pairs', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await catalogPairs({ app, browser, screen }, 'branch', 'branch');
});

test('capture #160 online catalog pairs', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await catalogPairs({ app, browser, screen }, 'online', 'online');
});

test('capture #160 POS, pairing and phone scanner pairs', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const ctx = { app, browser, screen };
  for (const [lang, theme] of [['ar', 'light'], ['en', 'dark']] as [Lang, Theme][]) {
    const name = `pos-${lang}-${theme}`;
    await browser.setViewport({ width: 1440, height: 900 });
    await openPrototype(ctx, `${PH}/?prototype=qr-phone-pairing`, lang, theme);
    await expect(screen.getByRole('heading', T(lang, 'البيع الحضوري', /^In-Store Sale/)).first()).toBeVisible({ timeout: 20_000 });
    await shot(ctx, `${name}-laptop--ref`);
    await screen.getByRole('button', T(lang, 'ربط الهاتف كقارئ', 'Pair Phone Scanner')).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-pair--ref`);

    const main = await openApp(ctx, lang, theme, { ar: 'بيع حضوري', en: 'Point of Sale' });
    await expect(main.getByRole('heading', T(lang, 'البيع الحضوري', 'In-store sale'))).toBeVisible({ timeout: 15_000 });
    await shot(ctx, `${name}-laptop--app`);
    await main.getByRole('button', T(lang, 'ربط الهاتف كقارئ', 'Pair phone scanner')).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await shot(ctx, `${name}-pair--app`);
    await browser.keyboard.press('Escape');
  }

  await browser.setViewport({ width: 390, height: 844 });
  for (const [lang, theme] of [['ar', 'light'], ['en', 'dark']] as [Lang, Theme][]) {
    await app.open(`${PH}/?prototype=qr-phone-scanner&lang=${lang}&theme=${theme}`);
    await settle(browser);
    await shot(ctx, `phone-${lang}-${theme}-unpaired--ref`);
    await app.open('/store/');
    await browser.evaluate(([language, mode]: string[]) => {
      localStorage.removeItem('damascene-phone-scanner-token');
      localStorage.setItem('damascene.auth.staff.language.v1', language);
      localStorage.setItem('damascene.auth.staff.theme.v1', mode);
    }, [lang, theme]);
    await app.open('/store/phone-scanner');
    await expect(screen.getByRole('heading', T(lang, 'الهاتف غير مقترن حالياً', 'Phone not paired yet'))).toBeVisible({ timeout: 15_000 });
    await shot(ctx, `phone-${lang}-${theme}-unpaired--app`);
  }
});
