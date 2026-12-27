import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #404: what one customer agreed to never reaches the next invoice, and every sale is paid in the same window.

test('an agreed total ends when the pieces change, and an open payment does not wait for the next visit', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const totals = main.getByRole('region', 'إجمالي الفاتورة');
  const payment = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  await main.getByRole('button', 'إضافة Mosaic Mirror').tap();
  await main.getByRole('button', 'زيادة كمية Mosaic Mirror').tap();
  await expect(totals).toContainText('$190');

  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  await payment.getByLabel('الإجمالي المتفق عليه').fill('200');
  await expect(payment.getByRole('region', 'إجمالي الفاتورة')).toContainText('أعلى من مجموع البنود بـ $10');
  await payment.getByLabel('الإجمالي المتفق عليه').fill('150');
  await expect(payment.getByText('أعلى من مجموع البنود', { exact: false })).toHaveCount(0);
  await payment.getByRole('button', 'العودة للتعديل').tap();
  await expect(totals).toContainText('$150');

  // $150 was agreed for two mirrors, not for one.
  await main.getByRole('button', 'إنقاص كمية Mosaic Mirror').tap();
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toContainText('فأُلغي الإجمالي المتفق عليه $150');
  await expect(totals).toContainText('$95');
  await expect(totals).not.toContainText('$150');

  // The page is left with the payment open. The next visit shows the invoice, so an Enter meant for it cannot sell.
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  await expect(payment).toBeVisible();
  await app.open('/store/pos');
  await expect(main.getByRole('button', 'زيادة كمية Mosaic Mirror')).toBeEnabled();
  await expect(payment).toBeHidden();
  await main.getByRole('button', 'حذف Mosaic Mirror من الفاتورة').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible();
});

test('the main button uses the typed coupon, and the sale is paid in the payment window', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const coupon = main.getByRole('region', 'كوبون خصم');
  const field = coupon.getByLabel('رمز الكوبون');
  const review = main.getByRole('button', 'مراجعة الفاتورة');
  const payment = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  await main.getByRole('button', 'إضافة Mosaic Mirror').tap();
  await expect(main.getByRole('button', 'زيادة كمية Mosaic Mirror')).toBeVisible();

  // A code that is refused stops here, not after the customer has paid the full price.
  await field.fill('NOTACODE');
  await review.tap();
  await expect(coupon.getByRole('alert')).toContainText('غير صالح');
  await expect(field).toBeFocused();
  await expect(payment).toBeHidden();

  await field.fill('COAST5');
  await review.tap();
  const settle = payment.getByRole('region', 'إجمالي الفاتورة');
  await expect(settle).toContainText('$90');
  await expect(settle).toContainText('كوبون COAST5');
  await expect(payment.getByLabel('الإجمالي المتفق عليه')).toHaveCount(0);
  await payment.getByLabel('أعطاك العميل (اختياري)').fill('100');
  await expect(payment.getByRole('status')).toHaveText('أعد له $10');
  await payment.getByRole('button', 'تثبيت البيع').tap();
  const receipt = main.getByRole('article', 'فاتورة البيع المؤكد');
  await expect(receipt).toContainText('COAST5');
  await expect(receipt).toContainText('$90');
  await main.getByRole('button', 'بيع جديد').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible();
});

test('a sale at an agreed total ends without a warning about it', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const payment = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  await main.getByRole('button', 'إضافة Mosaic Mirror').tap();
  await expect(main.getByRole('button', 'زيادة كمية Mosaic Mirror')).toBeVisible();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  await payment.getByLabel('الإجمالي المتفق عليه').fill('80');
  await payment.getByRole('button', 'تثبيت البيع').tap();
  await expect(main.getByRole('article', 'فاتورة البيع المؤكد')).toContainText('$80');
  // Every toast that shows up from here on, also one that is gone again.
  await browser.evaluate(() => {
    const said = ((window as any).said = [] as string[]);
    new MutationObserver((changes) => changes.forEach(({ addedNodes }) => addedNodes.forEach((node) => said.push(node.textContent ?? ''))))
      .observe(document.querySelector('[aria-label="الإشعارات"]')!, { childList: true, subtree: true });
  });
  await main.getByRole('button', 'بيع جديد').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible();

  expect((await browser.evaluate(() => (window as any).said as string[])).filter((text) => text.includes('الإجمالي المتفق عليه'))).toEqual([]);
});

test('the payment waits for a coupon that is on its way', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const coupon = main.getByRole('region', 'كوبون خصم');
  const payment = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  const address = /\/pos\/draft\/coupon$/;
  await browser.route(address, async (route) => { await held; await route.continue(); });
  await main.getByRole('button', 'إضافة Mosaic Mirror').tap();
  await expect(main.getByRole('button', 'زيادة كمية Mosaic Mirror')).toBeVisible();
  await coupon.getByLabel('رمز الكوبون').fill('COAST5');
  await coupon.getByRole('button', 'تطبيق الكوبون').tap();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  answer();

  await expect(payment.getByRole('region', 'إجمالي الفاتورة')).toContainText('كوبون COAST5');
  await browser.unroute(address);
  await payment.getByRole('button', 'العودة للتعديل').tap();
  await coupon.getByRole('button', 'إزالة الكوبون').tap();
  await main.getByRole('button', 'حذف Mosaic Mirror من الفاتورة').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible();
});

test('on a phone the next name is typed over the one that was added', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const search = main.getByLabel('البحث عن منتج بالاسم');
  await search.fill('Mosaic');
  await main.getByRole('region', 'إضافة سريعة من الكتالوج').getByRole('button', 'إضافة Mosaic Mirror').tap();
  await expect(main.getByRole('group', 'كمية Mosaic Mirror')).toHaveText('1');
  await search.tap();
  await browser.keyboard.type('Tray');
  await expect(search).toHaveValue('Tray');
  await main.getByRole('button', 'حذف Mosaic Mirror من الفاتورة').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible();
});
