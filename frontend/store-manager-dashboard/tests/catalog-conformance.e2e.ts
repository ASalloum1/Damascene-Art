import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { countIn } from '../../tests/support/countIn.mjs';
import { labelCutLine } from '../../tests/support/qrLabelCutLine.mjs';

// #160 (spec #157): the branch «المنتجات» tab against design A for product images
// (`prototype/product-multi-images` @ e13c4f18), which carries the #85 QR decision (fc183b12) and the
// #86 hub (24c50983) forward. Register rows B160-01, B160-02, B160-03, B160-07, B160-10, B160-11.

const findProduct = (main, name: string, english = false) => main.getByLabel(english ? 'Search name or QR…' : 'بحث عن منتج أو رمز QR…').fill(name);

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
  await expect(navigation.getByRole('link', english ? 'Products' : 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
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

/** The open dialog's header: the reference puts the title at the start and the close button at the end. */
function headerLayout(browser) {
  return browser.evaluate(() => {
    const title = document.querySelector('[role="dialog"] h2');
    const close = title?.closest('[data-staff-dialog-header]')?.querySelector('button');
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
  expect(await headerLayout(browser)).toBe('reference');
  // Q62 inspects one sticker's four dashed edges, independently of stock.
  const copies = Number(await single.getByRole('group', 'Label quantity').textContent());
  for (let i = 1; i < copies; i += 1) await single.getByRole('button', 'Decrease label count').tap();
  const sheet = await browser.waitForDownload(() => single.getByRole('button', 'Download PDF').tap());
  expect(labelCutLine(sheet.absolutePath)).toEqual({ dashed: 4, light: true, navy: false });
  await expect(single).toHaveCount(0);

  await main.getByRole('button', 'Select QR label for Mosaic Mirror').tap();
  await findProduct(main, 'Wooden Box', true);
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
  const photoCount = /^(صورتان|\d+ صورة?)$/;
  expect(countIn(await row.getByRole('img', photoCount).getAttribute('aria-label'))).toBe(count);
  await findProduct(main, 'Wooden Box');
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Wooden Box' }).getByRole('img', photoCount)).toHaveCount(0);

  await findProduct(main, 'Copper Tray');
  await main.getByRole('button', 'عرض الشبكة').tap();
  const card = main.getByRole('article').filter({ hasText: 'Copper Tray' });
  expect(countIn(await card.getByText(photoCount).textContent())).toBe(count);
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
  await expect(main.getByText(/No products yet|No products match/)).toHaveCount(0);
});

test('a failed request list shows one failure card with a retry and no empty queue', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const endpoint = '**/api/store-manager/product-requests*';
  await browser.route(endpoint, (route) => route.fulfill({ status: 503, json: {} }));
  await app.open('/store/?page=products&tab=requests');
  const main = screen.getByRole('main');
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل طلباتك' });
  await expect(failure).toBeVisible({ timeout: 15_000 });
  await expect(main.getByText('لا توجد طلبات مطابقة للفلاتر الحالية.')).toHaveCount(0);
  await expect(main.getByRole('group', 'نوع طلباتي')).toHaveCount(0);
  await browser.unroute(endpoint);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('group', 'نوع طلباتي')).toBeVisible();
  await expect(failure).toHaveCount(0);
});

test('single QR labels use two copies without positive stock and stop at 1000', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  let stock: number | null = null;
  await browser.route('**/api/store-manager/products', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const product = json.data.products.find((item) => item.name === 'Mosaic Mirror');
    product.stock = stock;
    product.own_stock = stock;
    await route.fulfill({ status: response.status, json });
  });
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light');
  const results = [];
  for (const balance of [null, 0, 1234]) {
    stock = balance;
    if (balance !== null) await browser.reload();
    await findProduct(main, 'Mosaic Mirror');
    const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
    await row.getByRole('button', 'خيارات').tap();
    await screen.getByRole('menuitem', 'طباعة ملصقات QR').tap();
    const dialog = screen.getByRole('dialog');
    const quantity = dialog.getByRole('group', 'عدد الملصقات');
    results.push(Number(await quantity.textContent()));
    if (balance === 1234) await expect(quantity.getByRole('button', 'زيادة عدد الملصقات')).toBeDisabled();
    await dialog.getByRole('button', 'إغلاق').tap();
  }
  expect(results).toEqual([2, 2, 1000]);
});

test('a new branch product sends the QR toggle in the multipart request', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const main = await openCatalog({ app, browser, screen }, 'ar', 'light');
  const flags = [];
  // Keep the draft open to submit both states with identical fields and photos.
  await browser.route('**/api/store-manager/product-requests', async (route) => {
    if (route.request.method !== 'POST') return route.continue();
    flags.push(/name="qr_enabled"\r?\n\r?\n([01])/.exec(route.request.postData ?? '')?.[1]);
    await route.fulfill({ status: 422, json: { message: 'Keep the draft open.' } });
  });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('اسم المنتج').fill('QA Tray');
  await dialog.getByLabel('المادة والمواصفات').fill('Brass');
  await dialog.getByLabel('السعر المقترح').fill('120');
  await dialog.getByLabel('الكمية المتاحة').fill('2');
  await dialog.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  await expect(dialog.getByRole('article')).toHaveCount(1);
  const submit = dialog.getByRole('button', 'إرسال طلب الإضافة');
  await submit.tap();
  await expect.poll(() => flags.length).toBe(1);
  await dialog.getByRole('switch', 'إنشاء رمز QR').tap();
  await submit.tap();
  await expect.poll(() => flags.length).toBe(2);
  expect(flags).toEqual(['1', '0']);
});

test('the batch preview decodes at its displayed size with a four-module quiet zone', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const main = await openCatalog({ app, browser, screen }, 'en', 'light');
  await findProduct(main, 'Mosaic Mirror', true);
  await main.getByRole('button', 'Select QR label for Mosaic Mirror').tap();
  await main.getByRole('button', 'Review & Print (1)').tap();
  await expect(browser.locator('[role="dialog"] li img')).toBeVisible();
  const result = await browser.evaluate(async () => {
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    const image = document.querySelector<HTMLImageElement>('[role="dialog"] li img')!;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.clientWidth;
    canvas.height = image.clientHeight;
    const context = canvas.getContext('2d')!;
    // Canvas does not inherit the preview's CSS scaling mode.
    context.imageSmoothingEnabled = getComputedStyle(image).imageRendering !== 'pixelated';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // This seeded payload uses 21 modules. The first finder begins after four white modules.
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const first = pixels.findIndex((channel, index) => index % 4 === 0 && channel < 128) / 4;
    return {
      value: new BrowserQRCodeReader().decodeFromCanvas(canvas).getText(),
      leading: first % canvas.width, top: Math.floor(first / canvas.width),
    };
  });
  // A 48px frame leaves 46px for 21 modules and two four-module margins.
  const margin = Math.round(46 * 4 / 29);
  expect(result).toEqual({ value: 'QR-DA-001', leading: margin, top: margin });
});

// #179: the window answers in its own words under each field, and typed text never goes without a question.
test('#179 the branch add-product window names each wrong field, and asks before it drops typed text', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openCatalog({ app, browser, screen }, 'en', 'light');
  const open = main.getByRole('button', 'Add Product', { exact: true });
  const add = screen.getByRole('dialog', 'Add New Product');
  const question = screen.getByRole('dialog', 'Unsaved changes');
  const name = add.getByLabel('Product Name');

  // Untouched, it closes at once.
  await open.tap();
  await expect(add).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(add).toHaveCount(0);

  await open.tap();
  const submit = () => browser.evaluate(() => (document.querySelector('[role="dialog"] button[type="submit"]') as HTMLButtonElement).click());
  await submit();
  // The photos stand first in the window: a missing one is said together with the fields, and takes the focus (#404).
  const photos = add.getByRole('button', 'Upload product photos by dragging or clicking');
  const missing = add.getByRole('alert').filter({ hasText: 'Add at least one photo to create this product.' });
  await expect(photos).toBeFocused();
  await expect(missing).toHaveCount(1);
  await expect(add.getByText('Enter the product name.', { exact: true })).toBeVisible();
  await photos.setInputFiles('tests/fixtures/product-request.png');
  await expect(missing).toHaveCount(0);
  await submit();
  await expect(name).toBeFocused();
  // Every marked field, with the text its aria-describedby points at.
  expect(await browser.evaluate(() => Object.fromEntries([...document.querySelectorAll('[role="dialog"] form [aria-invalid="true"]')]
    .map((field) => [field.getAttribute('name'), (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').at(-1)])))).toEqual({
    name: 'Enter the product name.',
    details: 'Enter the product specifications.',
    price: 'Enter a price of 0 or more, with up to two decimal places.',
    quantity: 'Enter a whole quantity of at least 1.',
  });

  await name.fill('Copper tray');
  await browser.keyboard.press('Escape');
  await expect(question.getByRole('button', 'Keep editing')).toBeFocused();
  await browser.keyboard.press('Escape');
  await expect(name).toHaveValue('Copper tray');
  await add.getByRole('button', 'Close').tap();
  await question.getByRole('button', 'Discard changes').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});

test('#179 the request filters stay in the address through a reload, and an unknown value is ignored', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/?page=products&tab=requests&type=no-such-type&status=no-such-status');
  const main = screen.getByRole('main');
  const types = main.getByRole('group', 'نوع طلباتي');
  const all = main.getByRole('button', 'كل الحالات');
  await expect(types.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect(all).toHaveAttribute('aria-pressed', 'false');
  await types.getByRole('button', /^طلبات تعبئة/).tap();
  await all.tap();
  await browser.reload();
  await expect(types.getByRole('button', /^طلبات تعبئة/)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect(all).toHaveAttribute('aria-pressed', 'true');
});
