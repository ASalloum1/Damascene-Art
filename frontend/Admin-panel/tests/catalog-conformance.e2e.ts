import { openFromRail } from './support/navigation.ts';
import { staffXsrfToken } from './support/staffSignIn';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { countIn } from '../../tests/support/countIn.mjs';
import { labelCutLine } from '../../tests/support/qrLabelCutLine.mjs';

// #160 (spec #157): the stores manager's «المنتجات» tab against design A for product images
// (`prototype/product-multi-images` @ e13c4f18), which carries the #85 QR decision (fc183b12) and the
// #86 hub (24c50983) forward. Register rows B160-04, B160-06, B160-10, B160-11.

async function openCatalog({ app, browser, screen }, language: 'ar' | 'en', theme: 'light' | 'dark', marker: string) {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open(`/?catalog-preferences=${marker}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/?catalog-preferences=${marker}`);
  const english = language === 'en';
  await openFromRail(screen, english ? 'Products' : 'إدارة المنتجات');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', english ? 'Products' : 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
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

/** The text colour of the open dialog's first QR code chip (`QR-…`). */
function codeChipColour(browser) {
  return browser.evaluate(() => {
    const chip = [...document.querySelectorAll('[role="dialog"] bdi[dir="ltr"]')].find((node) => node.textContent?.startsWith('QR-'));
    return chip ? getComputedStyle(chip).color : 'missing';
  });
}

/** A missing chip counts as dark, so the check cannot pass without one. */
const isDarkChip = (colour: string) => colour === 'missing' || isDark(colour);

test('an admin prints one product\'s QR labels from the row menu and from the details window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'single-qr');
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Mosaic Mirror');
  const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(row).toBeVisible();

  // The page behind an open window is hidden from roles, so its stock is read first.
  const stock = countIn(await row.getByRole('cell', /قطع/).textContent());
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'طباعة ملصقات QR').tap();
  const single = screen.getByRole('dialog', 'طباعة ملصقات QR لمنتج واحد');
  await expect(single.getByRole('img', 'رمز QR للمنتج Mosaic Mirror')).toBeVisible();
  await expect(single).toContainText('QR-DA-001');
  await expect(single).toContainText('رمز QR واحد مشترك لكل وحدات هذا المنتج');
  const quantity = single.getByRole('group', 'عدد الملصقات');
  await expect(quantity).toHaveText(String(stock));
  await quantity.getByRole('button', 'زيادة عدد الملصقات').tap();
  await expect(quantity).toHaveText(String(stock + 1));
  await expect(single.getByRole('button', 'A4')).toHaveAttribute('aria-pressed', 'true');
  await single.getByRole('button', 'حراري').tap();
  await expect(single.getByRole('button', 'حراري')).toHaveAttribute('aria-pressed', 'true');
  const thermal = await browser.waitForDownload(() => single.getByRole('button', 'تنزيل PDF للمطبعة').tap());
  expect(thermal.suggestedFilename).toBe('damascene-art-qr-labels-thermal.pdf');
  await expect(single).toHaveCount(0);

  // The details window keeps the reference's action row: QR labels, add batch, edit and transfer.
  await row.getByRole('button', /^Mosaic Mirror/).tap();
  const details = screen.getByRole('dialog', 'Mosaic Mirror');
  for (const action of ['طباعة ملصقات QR', 'إضافة كمية', 'نقل بضاعة']) {
    await expect(details.getByRole('button', action)).toBeVisible();
  }
  await details.getByRole('button', 'طباعة ملصقات QR').tap();
  await expect(screen.getByRole('dialog', 'طباعة ملصقات QR لمنتج واحد')).toBeVisible();
  await screen.getByRole('dialog', 'طباعة ملصقات QR لمنتج واحد').getByRole('button', 'إغلاق').tap();
});

test('the English label windows mirror the reference layout and the dark catalog stays dark', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'en', 'dark', 'english-dark');

  // Dark theme (#86 §5): the filter bar, the table header and the rows sit on the dark surfaces.
  await expect(main.getByRole('row').nth(1)).toBeVisible({ timeout: 10_000 });
  expect(isDark(await effectiveBackground(browser, 'main table thead th'))).toBe(true);
  expect(isDark(await effectiveBackground(browser, 'main table tbody td'))).toBe(true);
  expect(isDark(await effectiveBackground(browser, 'main input[type="search"], main input'))).toBe(true);

  await main.getByLabel('Search name or QR…').fill('Mosaic Mirror');
  const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await row.getByRole('button', 'Options').tap();
  await expect(screen.getByRole('menu')).toBeVisible();
  expect(isDark(await effectiveBackground(browser, '[role="menu"]'))).toBe(true);
  expect(isDark(await browser.evaluate(() => getComputedStyle(document.querySelector('[role="menuitem"]')!).color))).toBe(false);
  await screen.getByRole('menuitem', 'Print QR Labels').tap();
  const single = screen.getByRole('dialog', 'Print Single-Product QR Labels');
  await expect(single.getByRole('img', 'QR code for Mosaic Mirror')).toBeVisible();
  await single.getByRole('button', 'A4').tap();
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
  // Dark (#86 §5): the QR code chip keeps light gold text on the dark window, as in the reference.
  expect(isDarkChip(await codeChipColour(browser))).toBe(false);
  // Q62 inspects one sticker's four dashed edges, independently of stock.
  const copies = Number(await single.getByRole('group', 'Label quantity').textContent());
  for (let i = 1; i < copies; i += 1) await single.getByRole('button', 'Decrease label count').tap();
  const sheet = await browser.waitForDownload(() => single.getByRole('button', 'Download PDF').tap());
  expect(labelCutLine(sheet.absolutePath)).toEqual({ dashed: 4, light: true, navy: false });
  await expect(single).toHaveCount(0);

  await main.getByLabel('Search name or QR…').fill('');
  // Newest cards come first, and the category seed adds cards newer than the catalog seed.
  await main.getByLabel('Rows per page').selectOption('50');
  await main.getByRole('button', 'Select QR label for Mosaic Mirror').tap();
  await main.getByRole('button', 'Select QR label for Wooden Box').tap();
  await main.getByRole('region', 'QR label selection').getByRole('button', 'Review & Print (2)').tap();
  const batch = screen.getByRole('dialog', 'Print Batch QR Labels (4 labels)');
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
  expect(isDarkChip(await codeChipColour(browser))).toBe(false);
  await batch.getByRole('button', 'Close').tap();

  // The English details window names every stock location in English (Central Warehouse, Online Store).
  await main.getByLabel('Search name or QR…').fill('Mosaic Mirror');
  await row.getByRole('button', /^Mosaic Mirror/).tap();
  const details = screen.getByRole('dialog', 'Mosaic Mirror');
  await expect(details).toContainText('Stock by Store');
  await expect(details).toContainText('Online Store');
  // The category has an English name too (#179), so no Arabic is left in the window.
  await expect(details).toContainText('Handmade Decor');
  expect(await browser.evaluate(() => /[\u0600-\u06FF]/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''))).toBe(false);
  await browser.keyboard.press('Escape');
});

test('a multi-photo product shows its photo count in the table and the grid', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'photo-count');
  // Seeded by E2EProductGallerySeeder: Copper Tray carries a two-photo gallery. The gallery endpoint is the source.
  const count = await browser.evaluate(async () => {
    const products = (await (await fetch('/api/admin/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const id = products.find((product) => product.name === 'Copper Tray').id;
    return (await (await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images.length;
  });
  expect(count).toBeGreaterThan(1);

  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Copper Tray');
  const row = main.getByRole('row').filter({ hasText: 'Copper Tray' });
  const photoCount = /^(صورتان|\d+ صورة?)$/;
  expect(countIn(await row.getByRole('img', photoCount).getAttribute('aria-label'))).toBe(count);
  // A single-photo product carries no count.
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Wooden Box');
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' }).getByRole('img', photoCount)).toHaveCount(0);

  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Copper Tray');
  await main.getByRole('button', 'عرض الشبكة').tap();
  const card = main.getByRole('article').filter({ hasText: 'Copper Tray' });
  expect(countIn(await card.getByText(photoCount).textContent())).toBe(count);
});

test('batch labels keep the R-RS chip and glyph with room for four quiet modules', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'batch-preview');
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Mosaic Mirror');
  await main.getByRole('button', 'تحديد ملصق QR للمنتج Mosaic Mirror').tap();
  await main.getByRole('button', 'مراجعة وطباعة (1)').tap();
  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByText('QR-DA-001', { exact: true })).toBeVisible();
  await expect(browser.locator('[role="dialog"] li img')).toBeVisible();
  const preview = await browser.evaluate(() => {
    const modal = document.querySelector('[role="dialog"]')!;
    const chip = [...modal.querySelectorAll('li *')].find((node) => node.textContent === 'QR-DA-001')!;
    const code = getComputedStyle(chip);
    const image = modal.querySelector<HTMLImageElement>('li img')!;
    const frame = getComputedStyle(image);
    return {
      border: code.borderWidth, background: code.backgroundColor, colour: code.color,
      monospace: code.fontFamily.includes('monospace'), frame: frame.borderWidth,
      width: image.offsetWidth, height: image.offsetHeight,
      download: Boolean(modal.querySelector('button svg.lucide-download')),
    };
  });
  // Match the R-RS outer frame. The real symbol keeps its four-module quiet zone inside it.
  expect(preview).toEqual({
    border: '0px', background: 'color(srgb 0.847059 0.65098 0.552941 / 0.15)', colour: 'rgb(116, 66, 47)',
    monospace: true, frame: '1px', width: 48, height: 48, download: true,
  });
});

test('catalog and details show one product code, batch intake shows only the real QR code', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'product-code');
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('QR-DA-001');
  const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  const title = row.getByRole('button', /^Mosaic Mirror/);
  const codes = (text: string) => text.match(/(?:QR-)?DA-001/g);
  const catalog = codes(await title.textContent());
  await title.tap();
  const details = screen.getByRole('dialog', 'Mosaic Mirror');
  const detail = codes(await details.textContent());
  await details.getByRole('button', 'إضافة كمية').tap();
  const intake = screen.getByRole('dialog', 'إضافة كمية لمنتج موجود');
  const batch = codes(await intake.textContent());
  expect({ catalog, detail, batch }).toEqual({ catalog: ['DA-001'], detail: ['DA-001'], batch: ['QR-DA-001'] });
});

test('a product with a 0 stock row at a store stays in that store\'s list', { session: 'admin' }, async ({ app, screen, browser }) => {
  await openCatalog({ app, browser, screen }, 'ar', 'light', 'zero-row-setup');
  const token = await staffXsrfToken(browser);
  // A new card at a branch with quantity 0 gets a 0 balance row there (ADR 0043).
  const productId = await browser.evaluate(async (csrf: string) => {
    const list = await (await fetch('/api/admin/transfers', { headers: { Accept: 'application/json' } })).json();
    const branch = list.data.locations.find((location: any) => location.name === 'Damascene Art Downtown');
    const response = await fetch('/api/admin/products', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf },
      body: JSON.stringify({ name: 'Zero Row Vase', store_id: branch.id, quantity: 0, price: 15 }),
    });
    return response.status === 201 ? (await response.json()).data.product.id : null;
  }, token);
  expect(productId).not.toBeNull();
  try {
    const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'zero-row');
    await main.getByLabel('الموقع').selectOption({ label: 'Damascene Art Downtown' });
    await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Zero Row Vase');
    const row = main.getByRole('row').filter({ hasText: 'Zero Row Vase' });
    await expect(row).toBeVisible();
    await expect(row.getByText('نافد المخزون')).toBeVisible();
  } finally {
    // The stack seeds once per run: later files expect the seeded catalog.
    const removed = await browser.evaluate(async ([id, csrf]: [number, string]) => (await fetch(`/api/admin/products/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'X-XSRF-TOKEN': csrf },
    })).status, [productId, token]);
    expect(removed).toBe(200);
  }
});

// #179: the window answers in its own words under each field, and typed text never goes without a question.
test('#179 the add-product window names each wrong field, and asks before it drops typed text', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'add-window-draft');
  const open = main.getByRole('button', 'إضافة منتج', { exact: true });
  const add = screen.getByRole('dialog', 'إضافة منتج جديد');
  const question = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  const name = add.getByLabel('اسم المنتج');
  // Every marked field, with the text its aria-describedby points at.
  const wrongFields = () => browser.evaluate(() => Object.fromEntries([...document.querySelectorAll('[role="dialog"] form [aria-invalid="true"]')]
    .map((field) => [field.getAttribute('name'), (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').at(-1)])));

  // Untouched, it closes at once.
  await open.tap();
  await expect(add).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(add).toHaveCount(0);

  await open.tap();
  // The window fills in the first location once the list is there; without one, that field is named too.
  await expect(add.getByLabel('الموقع')).not.toHaveValue('');
  await add.getByLabel('الموقع').selectOption({ value: '' });
  const save = add.getByRole('button', 'إضافة واعتماد مباشرة');
  await save.tap();
  // The photos stand first in the window: a missing one is said together with the fields, and takes the focus (#404).
  const photos = add.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار');
  await expect(photos).toBeFocused();
  await expect(add.getByText('أضف صورة واحدة على الأقل لإنشاء المنتج.', { exact: true })).toBeVisible();
  const problems = {
    name: 'أدخل اسم المنتج.',
    details: 'أدخل مواصفات المنتج.',
    price: 'أدخل السعر رقماً من 0 فما فوق، بمنزلتين عشريتين على الأكثر.',
    quantity: 'أدخل كمية صحيحة لا تقل عن 1.',
    store_id: 'اختر الموقع.',
  };
  expect(await wrongFields()).toEqual(problems);
  await photos.setInputFiles('tests/fixtures/product-request.png');
  await expect(add.getByText('أضف صورة واحدة على الأقل لإنشاء المنتج.', { exact: true })).toHaveCount(0);
  await save.tap();
  await expect(name).toBeFocused();
  expect(await wrongFields()).toEqual(problems);
  await name.fill('صينية نحاس');
  expect(Object.keys(await wrongFields())).toEqual(['details', 'price', 'store_id', 'quantity']);

  const ways = [
    () => browser.keyboard.press('Escape'),
    () => add.getByRole('button', 'إغلاق').tap(),
    async () => {
      await browser.mouse.move(12, 300);
      await browser.mouse.down();
      await browser.mouse.up();
    },
  ];
  for (const close of ways) {
    await close();
    await expect(question.getByRole('button', 'متابعة التعديل')).toBeFocused();
    await browser.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(name).toHaveValue('صينية نحاس');
  }
  await browser.keyboard.press('Escape');
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(add).toHaveCount(0);
  await expect(question).toHaveCount(0);
});

test('#179 the product filters stay in the address through a reload and Back, and an unknown value is ignored', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/products?tab=catalog&status=no-such-status&price=no-such-price');
  const main = screen.getByRole('main');
  const search = main.getByLabel('بحث عن منتج أو رمز QR…');
  const status = main.getByLabel('الحالة');
  await expect(main.getByRole('row').nth(2)).toBeVisible({ timeout: 15_000 });
  await expect(status).toHaveValue('');

  await search.pressSequentially('Mosaic');
  await expect(search).toHaveValue('Mosaic');
  await expect(search).toBeFocused();
  await status.selectOption({ value: 'active' });
  await expect(browser).toHaveURL(/[?&]q=Mosaic\b/);
  await expect(browser).toHaveURL(/[?&]status=active\b/);
  await browser.reload();
  await expect(search).toHaveValue('Mosaic', { timeout: 15_000 });
  await expect(status).toHaveValue('active');
  await expect(main.getByRole('row').filter({ hasText: 'Mosaic Mirror' })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' })).toHaveCount(0);

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'الرئيسية').tap();
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await app.back();
  await expect(search).toHaveValue('Mosaic', { timeout: 15_000 });
  await expect(status).toHaveValue('active');

  // Another tab starts without them.
  await main.getByRole('tab', 'المخزون والمستودع').tap();
  await expect(main.getByLabel('بحث في أرصدة المنتجات')).toHaveValue('', { timeout: 15_000 });
  await expect(browser).not.toHaveURL(/[?&](q|status)=/);
});

test('#179 the product tabs answer the arrow keys, Home and End, and name their panel', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/products');
  const main = screen.getByRole('main');
  const tabs = main.getByRole('tablist').first().getByRole('tab');
  await expect(tabs.nth(3)).toBeVisible({ timeout: 15_000 });
  await tabs.first().focus();
  // In Arabic the next tab is on the left.
  for (const [key, index] of [['ArrowLeft', 1], ['End', 3], ['ArrowLeft', 0], ['ArrowRight', 3], ['Home', 0]] as const) {
    await browser.keyboard.press(key);
    await expect(tabs.nth(index)).toBeFocused();
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
  }
  expect(await browser.evaluate(() => {
    const tab = document.querySelector('main [role="tab"][aria-selected="true"]')!;
    return document.getElementById(tab.getAttribute('aria-controls') ?? '')?.getAttribute('role');
  })).toBe('tabpanel');
});

test('#179 list photos load on demand and hold their place, and a grid card is headed right under the page title', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light', 'list-photos');
  await expect(main.getByRole('row').nth(2)).toBeVisible();
  const photos = () => browser.evaluate(() => [...document.querySelectorAll('main table img, main article img')]
    .map((image) => [image.getAttribute('loading'), image.hasAttribute('width') && image.hasAttribute('height')].join(' ')));
  await expect.poll(async () => (await photos()).length).toBeGreaterThan(0);
  expect([...new Set(await photos())]).toEqual(['lazy true']);
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Mosaic Mirror');
  await main.getByRole('button', 'عرض الشبكة').tap();
  await expect(main.getByRole('heading', 'Mosaic Mirror', { level: 2 })).toBeVisible();
  expect([...new Set(await photos())]).toEqual(['lazy true']);
});
