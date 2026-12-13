import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { labelCutLine } from '../../tests/support/qrLabelCutLine.mjs';

// #160 (spec #157): the branch «المنتجات» tab against design A for product images
// (`prototype/product-multi-images` @ e13c4f18), which carries the #85 QR decision (fc183b12) and the
// #86 hub (24c50983) forward. Register rows B160-01, B160-02, B160-03, B160-07, B160-10, B160-11.

const findProduct = (main, name: string, english = false) => main.getByLabel(english ? 'Search name or QR...' : 'بحث عن منتج أو رمز QR...').fill(name);

async function openCatalog({ app, browser, screen }, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await browser.reload();
  const english = language === 'en';
  const navigation = screen.getByRole('navigation', english ? 'Main navigation' : 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', english ? 'Products' : 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await navigation.getByRole('button', english ? 'Products' : 'إدارة المنتجات').tap();
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', english ? 'Products Management' : 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

/** The colour behind an element: its own background, or the first opaque one among its ancestors. */
function effectiveBackground(browser, selector: string) {
  return browser.evaluate((css: string) => {
    let node = document.querySelector(css);
    while (node) {
      const colour = getComputedStyle(node).backgroundColor;
      const alpha = colour.startsWith('rgba') ? Number(colour.split(',')[3].replace(')', '')) : 1;
      if (colour !== 'transparent' && alpha > 0.5) return colour;
      node = node.parentElement;
    }
    return 'none';
  }, selector);
}

const isDark = (colour: string) => {
  const [r, g, b] = (colour.match(/\d+(\.\d+)?/g) ?? ['255', '255', '255']).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.35;
};

/** The open dialog's header: the reference puts the title at the start and the close button at the end. */
function headerLayout(browser) {
  return browser.evaluate(() => {
    const title = document.querySelector('[role="dialog"] h2');
    const close = title?.parentElement?.querySelector('button');
    if (!title || !close) return 'missing';
    const start = document.querySelector('[role="dialog"]')?.getAttribute('dir') === 'rtl'
      ? title.getBoundingClientRect().right > close.getBoundingClientRect().right
      : title.getBoundingClientRect().left < close.getBoundingClientRect().left;
    return start ? 'reference' : 'mirrored';
  });
}

test('the branch\'s English label windows mirror the reference layout and the dark table header stays dark', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'en', 'dark');

  // Dark theme (#86 §5): the table header keeps the dark navy surface and its gold labels.
  await expect(main.getByRole('row').nth(1)).toBeVisible({ timeout: 10_000 });
  expect(isDark(await effectiveBackground(browser, 'main table thead th'))).toBe(true);
  expect(isDark(await effectiveBackground(browser, 'main table tbody td'))).toBe(true);

  await findProduct(main, 'Mosaic Mirror', true);
  const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await row.getByRole('button', 'Options').tap();
  await expect(screen.getByRole('menu')).toBeVisible();
  expect(isDark(await effectiveBackground(browser, 'main [role="menu"]'))).toBe(true);
  expect(isDark(await browser.evaluate(() => getComputedStyle(document.querySelector('main [role="menuitem"]')!).color))).toBe(false);
  await row.getByRole('menuitem', 'Print QR Labels').tap();
  const single = screen.getByRole('dialog', 'Print Single-Product QR Labels');
  await expect(single.getByRole('img', 'QR code for Mosaic Mirror')).toBeVisible();
  await single.getByRole('button', 'A4').tap();
  const sheet = await browser.waitForDownload(() => single.getByRole('button', 'Download PDF').tap());
  expect(labelCutLine(sheet.absolutePath)).toEqual({ dashed: 4, light: true, navy: false });
  // LTR: the label count leads the toolbar and the format pills close it; Print and Download end the footer.
  expect(await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const quantity = dialog?.querySelector('[role="group"][aria-label="Label quantity"]');
    const format = dialog?.querySelector('[role="group"][aria-label="Label format"]');
    const download = [...(dialog?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === 'Download PDF');
    const print = [...(dialog?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === 'Print');
    if (!quantity || !format || !download || !print) return 'missing';
    return quantity.getBoundingClientRect().left < format.getBoundingClientRect().left
      && print.getBoundingClientRect().left < download.getBoundingClientRect().left ? 'reference' : 'mirrored';
  })).toBe('reference');
  expect(await headerLayout(browser)).toBe('reference');
  await single.getByRole('button', 'Close').tap();

  await main.getByRole('button', 'Select QR label for Mosaic Mirror').tap();
  await findProduct(main, 'Wooden Box', true);
  await main.getByRole('button', 'Select QR label for Wooden Box').tap();
  await main.getByRole('region', 'QR label selection').getByRole('button', 'Review & Print (2)').tap();
  const batch = screen.getByRole('dialog', 'Print Batch QR Labels (2)');
  await expect(batch.getByRole('listitem')).toHaveCount(2);
  // LTR: each row reads QR code, name and price, then the label count; the footer reads format, then actions.
  expect(await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const item = dialog?.querySelector('li');
    const preview = item?.querySelector('img');
    const stepper = item?.querySelector('[role="group"]');
    const format = dialog?.querySelector('[role="group"][aria-label="Label format"]');
    const download = [...(dialog?.querySelectorAll('button') ?? [])].find((button) => button.textContent?.trim() === 'Download print PDF');
    if (!preview || !stepper || !format || !download) return 'missing';
    return preview.getBoundingClientRect().left < stepper.getBoundingClientRect().left
      && format.getBoundingClientRect().left < download.getBoundingClientRect().left ? 'reference' : 'mirrored';
  })).toBe('reference');
  // The count reads − n + from left to right and the formats read A4, then thermal, as in the reference.
  expect(await browser.evaluate(() => {
    const stepper = document.querySelector('[role="dialog"] li [role="group"]');
    const buttons = [...(stepper?.querySelectorAll('button') ?? [])].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const pills = [...document.querySelectorAll('[role="dialog"] [role="group"][aria-label="Label format"] button')]
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map((button) => button.textContent?.trim());
    return [buttons[0]?.getAttribute('aria-label'), buttons.at(-1)?.getAttribute('aria-label'), pills[0]];
  })).toEqual(['Decrease label count', 'Increase label count', 'A4']);
  expect(await headerLayout(browser)).toBe('reference');
  await batch.getByRole('button', 'Close').tap();
});

test('a multi-photo product shows its photo count in the branch table and grid', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light');
  // Seeded by E2EProductGallerySeeder: Copper Tray carries a two-photo gallery. The gallery endpoint is the source.
  const count = await browser.evaluate(async () => {
    const products = (await (await fetch('/api/store-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const id = products.find((product) => product.name === 'Copper Tray').id;
    return (await (await fetch(`/api/store-manager/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images.length;
  });
  expect(count).toBeGreaterThan(1);

  await findProduct(main, 'Copper Tray');
  const row = main.getByRole('row').filter({ hasText: 'Copper Tray' });
  await expect(row.getByLabel(`${count} صور`)).toBeVisible();
  await findProduct(main, 'Wooden Box');
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' }).getByLabel(/صور$/)).toHaveCount(0);

  await findProduct(main, 'Copper Tray');
  await main.getByRole('button', 'عرض الشبكة').tap();
  const card = main.getByRole('article').filter({ hasText: 'Copper Tray' });
  await expect(card.getByText(`${count} صور`, { exact: true })).toBeVisible();
});

test('a multi-photo product shows its photo count in the online manager\'s table', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'en', 'light');
  const count = await browser.evaluate(async () => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const id = products.find((product) => product.name === 'Copper Tray').id;
    return (await (await fetch(`/api/online-manager/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images.length;
  });
  expect(count).toBeGreaterThan(1);

  await findProduct(main, 'Copper Tray', true);
  await expect(main.getByRole('row').filter({ hasText: 'Copper Tray' }).getByLabel(`${count} photos`)).toBeVisible();
});

test('a failed catalog request does not report an empty catalog', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/store-manager/products', route => route.fulfill({ status: 500, json: {} }));
  const main = await openCatalog({ app, browser, screen }, 'en', 'dark');
  await expect(main.getByRole('alert').filter({ hasText: 'Could not load products' })).toBeVisible();
  await expect(main.getByRole('table')).toHaveCount(0);
  await expect(main.getByText(/No product cards yet|No data/)).toHaveCount(0);
});
