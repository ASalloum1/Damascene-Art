import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { accountButton, readIn } from './support/header.ts';
import { chooseCountry, countryField } from './support/address.ts';
import { confirmOrder, orderPlaced, stepTitle } from './support/checkout.ts';
import { createStaffJar } from './support/staff-jar.mjs';
import { orderTitle, receipt } from './support/orders.ts';
import { signInAs } from './support/account.ts';

type Staff = ReturnType<typeof createStaffJar>;

const CONTACT = 'نتواصل معك لتحديد آلية الشحن وتكلفته وطريقة الدفع.';
const COURIER_NOTICE = 'أجرة التوصيل غير محسوبة هنا: تدفعها للمندوب عند الاستلام، ولا نعرف مبلغها قبل ذلك.';
const CASH = 'الدفع عند الاستلام';

async function post(staff: Staff, path: string, data = {}, status = 200) {
  const response = await staff.request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  expect(response.status).toBe(status);
  return response.json();
}

test('the chosen shipping country controls whether the courier can record a refusal', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const bill = main.getByRole('complementary', 'الحساب');
  await app.open('/login');
  await signInAs(screen, 'delivery');
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });

  const branch = createStaffJar(app.baseUrl!);
  const online = createStaffJar(app.baseUrl!);
  await branch.login(credentials.user('branch').username, process.env.E2E_USER_BRANCH_PASSWORD ?? 'password123');
  await online.login(credentials.user('online').username, process.env.E2E_USER_ONLINE_PASSWORD ?? 'password123');

  for (const [code, name, city] of [['DE', 'ألمانيا', 'Berlin'], ['SY', 'سوريا', 'Damascus']]) {
    const abroad = code === 'DE';
    await browser.setViewport(abroad ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await app.open('/shop');
    await main.getByRole('link', /Wooden Box/).first().tap();
    await main.getByRole('button', 'أضف إلى السلة').tap();
    await expect(main.getByText(/^صار في سلتك\./)).toBeVisible({ timeout: 10_000 });
    await app.open('/checkout');
    // With one address kept, the checkout opens on the look over the order. The second round has two, and it asks first.
    if (abroad) await main.getByRole('button', 'غيّر العنوان').tap({ timeout: 10_000 });
    await expect(stepTitle(screen, 'أين نوصل طلبك؟')).toBeVisible({ timeout: 10_000 });
    // The step where the address is chosen says at once how an order to that country is sent and paid. On a computer the bill
    // beside it says it; on a phone the bill is folded, and the sentence stands under the address, before it in the page.
    if (!abroad) {
      await main.getByRole('radio', /Berlin/).check();
      await expect(main.getByText(CONTACT, { exact: true }).first()).toBeVisible();
    }
    await main.getByRole('radio', /عنوان آخر/).check();
    await expect(countryField(screen)).toContainText(process.env.E2E_BROWSER_TIMEZONE === 'Europe/Berlin' ? 'ألمانيا' : 'سوريا');
    await chooseCountry(screen, name);
    if (abroad) await expect(bill.getByText(CONTACT, { exact: true })).toBeVisible();
    else await expect(main.getByText(CONTACT, { exact: true })).toHaveCount(0);
    expect(await browser.evaluate(() => getComputedStyle(document.querySelector('main [role="combobox"]')!).direction)).toBe('rtl');
    await main.getByLabel('الشارع والبناء').fill('Main Road');
    await main.getByLabel('المدينة').fill(city);
    if (abroad) await main.getByLabel(/^الرمز البريدي/).fill('10115');
    await main.getByRole('button', 'احفظ العنوان وتابع').tap();

    // The look over the order says it once more, beside the button that confirms.
    await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
    const goesTo = main.getByRole('listitem').filter({ has: screen.getByRole('button', /^(غيّر العنوان|Change the address)$/) });
    await expect(goesTo).toContainText(abroad ? 'Main Road، Berlin، 10115، ألمانيا' : 'Main Road، Damascus، سوريا');
    await expect(bill.getByText(CONTACT, { exact: true })).toHaveCount(abroad ? 1 : 0);
    await expect(bill.getByText(COURIER_NOTICE, { exact: true })).toHaveCount(abroad ? 0 : 1);
    await expect(bill.getByText(CASH, { exact: false })).toHaveCount(abroad ? 0 : 1);
    if (abroad) {
      await readIn(screen, 'en');
      await expect(goesTo).toContainText('Main Road, Berlin, 10115, Germany');
      await readIn(screen, 'ar');
    }
    await confirmOrder(screen);

    // The page that thanks for the order: nothing is paid to a courier abroad.
    await expect(main).toContainText(name);
    if (abroad) {
      await expect(main.getByText(CONTACT, { exact: true })).toBeVisible();
      await expect(main.getByText('نتواصل معك قبل ذلك لنتفق على الشحن والدفع، ثم نشحنه.', { exact: true })).toBeVisible();
      await expect(main).not.toContainText('المندوب');
      await expect(main).not.toContainText('عند الاستلام');
      await readIn(screen, 'en');
      await expect(main.getByText('We contact you to agree on how it ships, what that costs and how you pay.', { exact: true })).toBeVisible();
      await expect(main).not.toContainText('courier');
      await expect(main).not.toContainText('cash');
      await readIn(screen, 'ar');
    } else {
      await expect(main.getByText(CONTACT, { exact: true })).toHaveCount(0);
      await expect(main.getByText('تدفعه عند الاستلام، بالإضافة إلى أجرة توصيل المندوب.', { exact: true })).toBeVisible();
    }
    const number = (await orderPlaced(screen).textContent())!.match(/ORD-\d{8}-\d{4}/)![0];
    // The order's own page says the same until the order leaves. Then its terms are agreed, and the record
    // holds only the price: not that a courier takes it, nor that the order is paid on delivery.
    await main.getByRole('link', 'افتح طلبي').tap();
    await expect(receipt(screen)).toContainText(number, { timeout: 10_000 });
    await expect(main.getByText(abroad ? CONTACT : CASH, { exact: true })).toBeVisible();
    await expect(main.getByText(abroad ? CASH : CONTACT, { exact: true })).toHaveCount(0);

    const orders = '/api/online-manager/orders';
    const list = await (await online.request(orders)).json();
    const listed = list.data.orders.find((item: { order_number: string }) => item.order_number === number);
    const path = orders + '/' + listed.id;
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
    await expect(orderTitle(screen, 'في الطريق إليك')).toBeVisible({ timeout: 10_000 });
    await expect(receipt(screen)).toContainText(new RegExp((abroad ? 'تكلفة الشحن' : 'الشحن \\(للمندوب\\)') + '\\s*\\$8'));
    await expect(main.getByText(CONTACT, { exact: true })).toHaveCount(0);
    await expect(main.getByText(CASH, { exact: true })).toHaveCount(abroad ? 0 : 1);
    // «طلباتي» names the same price: only in Syria does a courier take it.
    await main.getByRole('link', 'كل طلباتي').tap();
    const row = main.getByRole('listitem').filter({ has: screen.getByRole('link', `افتح الطلب ${number}`) });
    await expect(row).toContainText(abroad ? '$42، والشحن $8' : '$42، وللمندوب $8', { timeout: 10_000 });
    const result = await post(online, path + '/refuse', {
      reason: 'no_defect', destination_store_id: allocation.source.id,
    }, code === 'SY' ? 200 : 422);
    if (code === 'SY') expect(result.data.order.status).toBe('refused');
    else expect(result.errors.international_order).toBeDefined();
  }
});
