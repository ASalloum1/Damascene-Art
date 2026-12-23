import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';

type Staff = ReturnType<typeof createStaffJar>;

async function post(staff: Staff, path: string, data = {}, status = 200) {
  const response = await staff.request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  expect(response.status).toBe(status);
  return response.json();
}

test('the chosen shipping country controls whether the courier can record a refusal', async ({ app, browser, screen }) => {
  const customer = credentials.user('delivery');
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  const chooseLanguage = async (language: 'English' | 'العربية') => {
    await header.getByRole('button', /قائمة الحساب|account menu/i).tap();
    await header.getByRole('radio', language).tap();
    await browser.keyboard.press('Escape');
  };
  await app.open('/login');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible();

  const branch = createStaffJar(app.baseUrl!);
  const online = createStaffJar(app.baseUrl!);
  await branch.login(credentials.user('branch').username, process.env.E2E_USER_BRANCH_PASSWORD ?? 'password123');
  await online.login(credentials.user('online').username, process.env.E2E_USER_ONLINE_PASSWORD ?? 'password123');

  for (const [code, name, city] of [['DE', 'ألمانيا', 'Berlin'], ['SY', 'سوريا', 'Damascus']]) {
    await browser.setViewport(code === 'DE' ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await app.open('/shop');
    await main.getByRole('button', 'Wooden Box').tap();
    await main.getByRole('button', 'أضف للسلة').tap();
    await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible();
    await app.open('/checkout');
    const address = main.getByLabel('عنوان التوصيل');
    await address.selectOption('+ إضافة عنوان جديد');
    const country = main.getByRole('combobox', 'البلد');
    await expect(country).toHaveValue(process.env.E2E_BROWSER_TIMEZONE === 'Europe/Berlin' ? 'DE' : 'SY');
    await country.selectOption(name);
    await expect(country).toHaveValue(code);
    expect(await browser.evaluate(() => getComputedStyle(document.querySelector('select[name="country"]')!).direction)).toBe('rtl');
    await main.getByLabel('الشارع').fill('Main Road');
    await main.getByLabel('المدينة').fill(city);
    await main.getByLabel('الرمز البريدي').fill('10011');
    await main.getByRole('button', 'حفظ العنوان').tap();
    await expect(browser.locator('select[name="address_choice"] option:checked')).toHaveText(`Main Road, ${city}, ${name}`);
    if (code === 'DE') {
      await chooseLanguage('English');
      await expect(browser.locator('select[name="address_choice"] option:checked')).toHaveText('Main Road, Berlin, Germany');
      await chooseLanguage('العربية');
    }
    await main.getByRole('button', 'تأكيد الطلب').tap();
    const details = main.getByRole('region', /^(تفاصيل الطلب|Order details)$/);
    await expect(details.getByText(name, { exact: true })).toBeVisible();
    if (code === 'DE') {
      // One sentence in place of the shipping and payment rows: nothing is paid to a courier there.
      await expect(details.getByText('سنتواصل معك لتحديد تكلفة الشحن وطريقة الدفع.', { exact: true })).toBeVisible();
      await expect(details.getByText('تكلفة الشحن', { exact: true })).toHaveCount(0);
      await expect(details.getByText('طريقة الدفع', { exact: true })).toHaveCount(0);
      await expect(details).not.toContainText('المندوب');
      await expect(details).not.toContainText('الدفع عند الاستلام');
      await chooseLanguage('English');
      await expect(details.getByText('We will contact you to set the shipping cost and payment method.', { exact: true })).toBeVisible();
      await expect(details.getByText('Shipping', { exact: true })).toHaveCount(0);
      await expect(details.getByText('Payment method', { exact: true })).toHaveCount(0);
      await expect(details).not.toContainText('courier');
      await expect(details).not.toContainText('Cash on delivery');
      await chooseLanguage('العربية');
    } else {
      await expect(details.getByText('تكلفة الشحن', { exact: true })).toBeVisible();
      await expect(details.getByText('تُدفع للمندوب عند الاستلام', { exact: true })).toBeVisible();
      await expect(details.getByText('طريقة الدفع', { exact: true })).toBeVisible();
      await expect(details.getByText('الدفع عند الاستلام', { exact: true })).toBeVisible();
    }
    // Two buttons of one width: beside each other on a wide screen, the second under the first on a phone.
    await expect(main.getByRole('button', 'طلباتي')).toHaveCount(0);
    const [view, shop] = await Promise.all(['عرض الطلب', 'متابعة التسوق'].map((name) => main.getByRole('button', name).boundingBox()));
    expect(shop!.width).toBe(view!.width);
    if (code === 'DE') expect(shop!.y).toBe(view!.y);
    else {
      expect(shop!.y).toBeGreaterThan(view!.y + view!.height);
      expect(view!.width).toBe((await details.boundingBox())!.width);
    }
    const number = (await main.getByText(/^ORD-\d{8}-\d{4}$/).textContent())!.trim();

    const orders = '/api/online-manager/orders';
    const list = await (await online.request(orders)).json();
    const order = list.data.orders.find((row: { order_number: string }) => row.order_number === number);
    const path = orders + '/' + order.id;
    const allocation = order.items[0].allocations[0];
    await post(branch, '/api/store-manager/order-fulfillment-tasks/' + allocation.id + '/handoff');
    await post(online, path + '/allocations/' + allocation.id + '/receive');
    await post(online, path + '/ship', { agreed_shipping_price: 8 });
    const shipped = (await (await online.request(path)).json()).data.order;
    expect(shipped.shipping.country).toBe(code);
    expect(shipped.is_domestic).toBe(code === 'SY');
    expect(shipped.can_refuse).toBe(code === 'SY');
    const result = await post(online, path + '/refuse', {
      reason: 'no_defect', destination_store_id: allocation.source.id,
    }, code === 'SY' ? 200 : 422);
    if (code === 'SY') expect(result.data.order.status).toBe('refused');
    else expect(result.errors.international_order).toBeDefined();
  }
});
