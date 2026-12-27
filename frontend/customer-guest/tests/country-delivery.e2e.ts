import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';

type Staff = ReturnType<typeof createStaffJar>;

const CONTACT = 'سنتواصل معك لتحديد تكلفة الشحن وطريقة الدفع.';
const COURIER_NOTICE = 'تدفع تكلفة الشحن للمندوب عند الاستلام، منفصلة عن ثمن المنتجات.';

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

  // Checkout says how shipping and payment work in the country of the address, at once.
  const expectTerms = async (abroad: boolean) => {
    await expect(main.getByText(CONTACT, { exact: true })).toHaveCount(abroad ? 1 : 0);
    await expect(main.getByText(COURIER_NOTICE, { exact: true })).toHaveCount(abroad ? 0 : 1);
    await expect(main.getByText('تدفع ثمن طلبك نقداً', { exact: false })).toHaveCount(abroad ? 0 : 1);
  };
  const branch = createStaffJar(app.baseUrl!);
  const online = createStaffJar(app.baseUrl!);
  await branch.login(credentials.user('branch').username, process.env.E2E_USER_BRANCH_PASSWORD ?? 'password123');
  await online.login(credentials.user('online').username, process.env.E2E_USER_ONLINE_PASSWORD ?? 'password123');

  for (const [code, name, city] of [['DE', 'ألمانيا', 'Berlin'], ['SY', 'سوريا', 'Damascus']]) {
    await browser.setViewport(code === 'DE' ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await app.open('/shop');
    await main.getByRole('link', 'Wooden Box').tap();
    await main.getByRole('button', 'أضف للسلة').tap();
    await expect(main.getByText('✓ أُضيف المنتج إلى السلة')).toBeVisible();
    await app.open('/checkout');
    const address = main.getByLabel('عنوان التوصيل');
    if (code === 'SY') {
      await address.selectOption('Main Road, Berlin, ألمانيا');
      await expectTerms(true);
    }
    await address.selectOption('+ إضافة عنوان جديد');
    const country = main.getByRole('combobox', 'البلد');
    await expect(country).toHaveValue(process.env.E2E_BROWSER_TIMEZONE === 'Europe/Berlin' ? 'DE' : 'SY');
    await country.selectOption(name);
    await expect(country).toHaveValue(code);
    await expectTerms(code === 'DE');
    expect(await browser.evaluate(() => getComputedStyle(document.querySelector('select[name="country"]')!).direction)).toBe('rtl');
    await main.getByLabel('الشارع').fill('Main Road');
    await main.getByLabel('المدينة').fill(city);
    await main.getByLabel('الرمز البريدي').fill('10011');
    await main.getByRole('button', 'حفظ العنوان').tap();
    await expect(browser.locator('select[name="address_choice"] option:checked')).toHaveText(`Main Road, ${city}, ${name}`);
    await expectTerms(code === 'DE');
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
      await expect(details.getByText(CONTACT, { exact: true })).toBeVisible();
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
    // The order page says the same until the order leaves. Then its terms are agreed, and the record
    // holds only the price: not that a courier takes it, nor that the order is paid on delivery.
    await main.getByRole('button', 'عرض الطلب').tap();
    const delivery = main.getByRole('region', 'التوصيل والدفع');
    await expect(delivery.getByText(code === 'DE' ? CONTACT : 'الدفع عند الاستلام', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(delivery.getByText(code === 'DE' ? 'الدفع عند الاستلام' : CONTACT, { exact: true })).toHaveCount(0);

    const orders = '/api/online-manager/orders';
    const list = await (await online.request(orders)).json();
    const row = list.data.orders.find((item: { order_number: string }) => item.order_number === number);
    const path = orders + '/' + row.id;
    const { order } = (await (await online.request(path)).json()).data;
    const allocation = order.items[0].allocations[0];
    await post(branch, '/api/store-manager/order-fulfillment-tasks/' + allocation.id + '/handoff');
    await post(online, path + '/allocations/' + allocation.id + '/receive');
    await post(online, path + '/ship', { agreed_shipping_price: 8 });
    const shipped = (await (await online.request(path)).json()).data.order;
    expect(shipped.shipping.country).toBe(code);
    expect(shipped.is_domestic).toBe(code === 'SY');
    expect(shipped.can_refuse).toBe(code === 'SY');
    await browser.reload();
    const summary = main.getByRole('region', 'الملخص');
    await expect(summary.getByText(code === 'DE' ? 'الشحن' : 'الشحن (للمندوب)', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(summary.getByText('$8', { exact: true })).toBeVisible();
    await expect(delivery.getByText(CONTACT, { exact: true })).toHaveCount(0);
    await expect(delivery.getByText('الدفع عند الاستلام', { exact: true })).toHaveCount(code === 'DE' ? 0 : 1);
    // The card in the list names the same price: only in Syria does a courier take it.
    await main.getByRole('button', 'العودة إلى الطلبات').tap();
    const current = main.getByRole('region', /^طلبات جارية/);
    const card = current.getByRole('listitem').filter({ hasText: number });
    await expect(card.getByText(code === 'DE' ? '$8 تكلفة الشحن' : '$8 للمندوب عند الاستلام', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(card.getByText(code === 'DE' ? '$8 للمندوب عند الاستلام' : '$8 تكلفة الشحن', { exact: true })).toHaveCount(0);
    const result = await post(online, path + '/refuse', {
      reason: 'no_defect', destination_store_id: allocation.source.id,
    }, code === 'SY' ? 200 : 422);
    if (code === 'SY') expect(result.data.order.status).toBe('refused');
    else expect(result.errors.international_order).toBeDefined();
  }
});
