import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from './support/staffSignIn';

// Keep these saved-session checks separate from the reviewer journey that switches accounts.
test('a failed branch inventory load offers retry without an empty-stock message', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const endpoint = '**/api/store-manager/products';
  await browser.route(endpoint, (route) => route.fulfill({ status: 503, json: {} }));
  await app.open('/store/?page=products&tab=inventory');
  const main = screen.getByRole('main');
  const alert = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل أرصدة المخزون' });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(main).not.toContainText('لا توجد منتجات متوفرة');
  // No count is known yet, so the three indicators say so instead of zero.
  const indicators = main.getByRole('group', 'مؤشرات المخزون');
  await expect(indicators.getByText('—')).toHaveCount(3);
  await expect(indicators).not.toContainText('0');
  await browser.unroute(endpoint);
  await alert.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('button', /^Mosaic Mirror/)).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(indicators.getByText('—')).toHaveCount(0);
});

test('closing a window opened from a product in the stock tab comes back to that product and its search', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/products?tab=inventory');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  await main.getByRole('button', /^Mosaic Mirror/).tap();
  const details = screen.getByRole('dialog', 'Mosaic Mirror');
  for (const [action, window] of [['طلب تعديل', 'طلب تعديل: Mosaic Mirror'], ['إضافة كمية', 'إضافة كمية لمنتج موجود'], ['طباعة ملصقات QR', 'طباعة ملصقات QR لمنتج واحد']]) {
    await details.getByRole('button', action).tap();
    const opened = screen.getByRole('dialog', window);
    await expect(opened).toBeVisible({ timeout: 10_000 });
    await opened.press('Escape');
    await expect(opened).toHaveCount(0);
    await expect(details).toBeVisible();
    const { searchParams } = new URL(await browser.url());
    expect([searchParams.get('tab'), searchParams.get('q')]).toEqual(['inventory', 'Mosaic Mirror']);
  }
  await details.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(main.getByLabel('بحث في أرصدة المنتجات')).toHaveValue('Mosaic Mirror');
});

test('a branch manager adds a never-held catalog product to a refill and submits it once', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/products?tab=inventory');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  const products = (await browserApi(browser, '/api/store-manager/products')).payload.data.products;
  const absent = products.find((item) => item.has_site_balance === false);
  expect(absent).toBeTruthy();
  const code = `DA-${String(absent.id).padStart(3, '0')}`;
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (1)').tap();
  const form = screen.getByRole('dialog', /طلب تعبئة متعدد المنتجات/);
  const add = form.getByRole('button', 'إضافة منتج');
  await form.getByLabel('كمية Mosaic Mirror').fill('4');
  await expect(add).toBeVisible();
  // The solid Add action sits after the lines and above Send at the same RTL edge.
  expect(await browser.evaluate(() => {
    const form = document.getElementById('restock-form')!;
    const button = form.lastElementChild!;
    const bounds = button.getBoundingClientRect();
    const send = document.querySelector('button[form="restock-form"]')!.getBoundingClientRect();
    return button.textContent?.trim() === 'إضافة منتج'
      && getComputedStyle(button).backgroundColor !== 'rgba(0, 0, 0, 0)'
      && bounds.top >= form.querySelector('article')!.getBoundingClientRect().bottom
      && bounds.bottom <= send.top && Math.abs(bounds.left - send.left) < 1;
  })).toBe(true);
  await add.tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  const search = picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم');
  await expect(search).toBeFocused();
  await expect(screen.getByRole('dialog')).toHaveCount(1);
  await expect(picker.getByRole('option')).toHaveCount(products.length - 1);
  await expect(picker.getByRole('option', /Mosaic Mirror/)).toHaveCount(0);
  await search.fill(absent.name);
  await expect(picker.getByRole('option').filter({ hasText: code })).toBeVisible();
  await search.press('Escape');
  await expect(add).toBeFocused();
  await add.tap();
  await picker.getByRole('button', 'رجوع').tap();
  await expect(add).toBeFocused();
  await add.tap();
  await search.fill(code.toLowerCase());
  const option = picker.getByRole('option').filter({ hasText: code });
  await expect(option).toContainText(absent.name);
  await search.press('ArrowDown');
  await expect(option).toBeFocused();
  await option.press('Enter');
  await expect(add).toBeFocused();
  await expect(form.getByLabel('كمية Mosaic Mirror')).toHaveValue('4');
  await expect(form.getByLabel(`كمية ${absent.name}`)).toHaveValue('');
  await expect(form.getByRole('article')).toHaveCount(2);
  await add.tap();
  await expect(picker.getByRole('option').filter({ hasText: code })).toHaveCount(0);
  await search.press('Escape');
  await form.getByRole('button', 'إرسال إلى مدير المتاجر').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم إرسال طلب التعبئة' })).toBeVisible();
  const requests = (await browserApi(browser, '/api/store-manager/product-requests')).payload.data.requests;
  const submitted = requests.find((item) => item.type === 'restock'
    && item.lines.some((line) => line.product.id === absent.id));
  expect(submitted.lines).toHaveLength(2);
  expect(submitted.lines.find((line) => line.product.id === absent.id).quantity).toBeNull();
  expect(submitted.lines.find((line) => line.product.name === 'Mosaic Mirror').quantity).toBe(4);
});
