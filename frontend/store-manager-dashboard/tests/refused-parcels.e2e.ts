import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/staffShell.ts';

type Parcel = {
  id: number;
  destination: { name: string };
  order_id: number;
  order_number: string;
  received_at: string | null;
  units: Array<{ product_name: string }>;
};

// #302: the location chosen at refusal receives the parcel and inspects every piece.
// backend/database/seeders/E2ERefusedParcelsSeeder.php refuses three orders through checkout,
// «شحن» and «رفض عند الاستلام»: «Online Parcel Vase» (3 pieces) back to the online store,
// «Branch Parcel Bowl» (2 pieces) to Damascene Art Downtown, and «Inspected Parcel Plate»
// already received by the online manager.
async function parcels(browser, portal: string): Promise<Parcel[]> {
  return browser.evaluate(async (path) =>
    (await (await fetch(path, { headers: { Accept: 'application/json' } })).json()).data.parcels, `/api/${portal}/refused-parcels`);
}
const byProduct = (list: Parcel[], name: string) => list.find((parcel) => parcel.units[0].product_name === name)!;

async function expectCourierFieldSize(browser) {
  const sizes = await browser.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[name="courier_paid"]')!;
    const style = getComputedStyle(input);
    return [style.height, style.fontSize, getComputedStyle(input.labels![0]).fontSize];
  });
  expect(sizes).toEqual(['40px', '14px', '13px']);
}

test('the online manager receives a parcel sent to the online store and marks each piece', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  await app.open('/store/orders?tab=returns&section=parcels');
  await expect(main.getByRole('heading', /^طرود مرفوضة عند الاستلام/)).toBeVisible({ timeout: 15_000 });

  // Other stack seeders refuse parcels too (E2ERefusalCountSeeder), so count from the API.
  const list = await parcels(browser, 'online-manager');
  const awaiting = list.filter((parcel) => !parcel.received_at).length;
  const parcelsNav = main.getByRole('tablist', 'أقسام المرتجعات').getByRole('tab', /طرود المندوب/);
  // The tab counts the parcels that nobody has received yet.
  await expect(parcelsNav).toHaveText(`طرود المندوب ${awaiting}`);
  const vase = byProduct(list, 'Online Parcel Vase');
  const bowl = byProduct(list, 'Branch Parcel Bowl');
  const plate = byProduct(list, 'Inspected Parcel Plate');
  // Every parcel is listed: those this manager receives, then those the branches receive, then the received ones.
  const rows = main.getByRole('listitem').filter({ hasText: 'قطع' });
  await expect(rows).toHaveCount(list.length);
  await expect(rows.first().getByRole('button', /^استلام وفحص/)).toBeVisible();
  await expect(rows.last()).toContainText(plate.order_number);
  await expect(rows.last()).toContainText('استُلم');
  const groups = () => browser.evaluate(() => [...document.querySelectorAll('main h3')].map((title) => ({
    title: title.textContent?.replace(/[\d\s]+$/, ''), parcels: [...title.parentElement!.querySelectorAll('li strong')].map((number) => number.textContent ?? '').filter((text) => text.startsWith('ORD-')),
  })));
  const grouped = await groups();
  expect(grouped.map((group) => group.title)).toEqual(['تعود إليك', 'تعود إلى الفروع', 'مستلمة']);
  expect(grouped[0].parcels).toContain(vase.order_number);
  expect(grouped[2].parcels).toEqual([plate.order_number]);
  const bowlRow = rows.filter({ hasText: bowl.order_number });
  expect(grouped[1].parcels).toContain(bowl.order_number);
  await expect(bowlRow).toContainText('Damascene Art Downtown');
  await expect(bowlRow.getByRole('button')).toHaveCount(0);

  await rows.filter({ hasText: vase.order_number }).getByRole('button', /^استلام وفحص/).tap();
  // The inspection replaces the list inside the parcels panel.
  const card = main;
  await expect(card.getByRole('heading', `فحص الطرد ${vase.order_number}`)).toBeVisible();
  await expect(card.getByText('بانتظار الاستلام', { exact: true })).toBeVisible();
  await card.getByRole('button', 'تأكيد استلام الطرد').tap();
  await expect(card.getByRole('alert').filter({ hasText: 'اختر حالة القطعة' })).toHaveCount(3);

  const vaseOne = card.getByRole('radiogroup', 'Online Parcel Vase 1');
  await vaseOne.getByRole('radio', 'سليمة').tap();
  // No radio circles (owner review 2026-12-19): the native radio stays, transparent, so the arrow
  // keys still move the choice inside each piece's group.
  const opacities: string[] = await browser.evaluate(() =>
    [...document.querySelectorAll('[data-condition-group] input[type="radio"]')].map((radio) => getComputedStyle(radio).opacity));
  expect(opacities.length).toBeGreaterThan(0);
  expect(opacities.every((opacity) => opacity === '0')).toBe(true);
  await browser.keyboard.press('ArrowDown');
  await expect(vaseOne.getByRole('radio', 'تالفة')).toBeChecked();
  await browser.keyboard.press('ArrowUp');
  await expect(vaseOne.getByRole('radio', 'سليمة')).toBeChecked();
  await card.getByRole('radiogroup', 'Online Parcel Vase 2').getByRole('radio', 'تالفة').tap();
  await card.getByRole('radiogroup', 'Online Parcel Vase 3').getByRole('radio', 'ناقصة').tap();
  await card.getByRole('button', 'تأكيد استلام الطرد').tap();
  await expect(card.getByRole('alert').filter({ hasText: 'اكتب ملاحظة عن القطعة الناقصة' })).toBeVisible();
  await card.getByLabel('ملاحظة النقص (مطلوبة)').fill('لم تكن القطعة في الطرد');
  await expect(card.getByRole('status').filter({ hasText: '3 / 3' })).toBeVisible();
  const payment = card.getByLabel('المبلغ المدفوع للمندوب (USD)');
  await expect(payment).toHaveValue('');
  await expectCourierFieldSize(browser);
  await expect(card).toContainText('سعر التوصيل المتفق عليه: $12.50');
  await card.getByRole('button', 'تأكيد استلام الطرد').tap();
  await expect(payment).toBeFocused();
  await expect(card.getByRole('alert')).toContainText('أدخل المبلغ المدفوع للمندوب');
  await payment.fill('1.001');
  await card.getByRole('button', 'تأكيد استلام الطرد').tap();
  await expect(payment).toHaveAttribute('aria-invalid', 'true');
  await app.screenshot('online-parcel-courier-error');
  await payment.fill('0');
  const [receipt] = await Promise.all([
    browser.waitForResponse(new RegExp(`/api/online-manager/refused-parcels/${vase.id}/receive$`)),
    card.getByRole('button', 'تأكيد استلام الطرد').tap(),
  ]);
  expect(receipt.status).toBe(200);
  await expect(card.getByRole('status').filter({ hasText: 'تم استلام الطرد وتسجيل الفحص' })).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('استلمه Online Manager');
  await expect(card).toContainText('لم ندفع شيئاً للمندوب');
  await expect(card.getByRole('radiogroup', 'Online Parcel Vase 1').getByRole('radio', 'سليمة')).toBeChecked();
  await expect(card.getByRole('radiogroup', 'Online Parcel Vase 1').getByRole('radio', 'سليمة')).toBeDisabled();
  await expect(card.getByLabel('ملاحظة النقص (مطلوبة)')).toHaveValue('لم تكن القطعة في الطرد');
  await app.screenshot('online-parcel-inspected-desktop');

  // Back in the list it is received; the section meta counts only the branch parcel now.
  await card.getByRole('button', 'رجوع').tap();
  await expect(rows.filter({ hasText: vase.order_number })).toContainText('استُلم');
  expect((await groups()).find((group) => group.title === 'مستلمة')?.parcels).toContain(vase.order_number);
  await expect(parcelsNav).toHaveText(`طرود المندوب ${awaiting - 1}`);

  // An order still waiting for its parcel leads to the inspection (#404).
  const waiting = list.find((parcel) => !parcel.received_at && parcel.id !== vase.id && parcel.destination.name !== bowl.destination.name)!;
  await app.open(`/store/orders?tab=orders&open=${waiting.order_id}`);
  await main.getByRole('article', `تفاصيل الطلب ${waiting.order_number}`).getByRole('button', 'استلام وفحص').tap();
  await expect(main.getByRole('heading', `فحص الطرد ${waiting.order_number}`)).toBeVisible();

  // The order shows who received the parcel and each piece's result, after a fresh load.
  await app.open(`/store/orders?tab=orders&open=${vase.order_id}`);
  const order = main.getByRole('article', `تفاصيل الطلب ${vase.order_number}`);
  const result = order;
  await expect(result.getByRole('heading', `فحص الطرد ${vase.order_number}`)).toBeVisible({ timeout: 15_000 });
  await expect(result.getByRole('radiogroup', 'Online Parcel Vase 2').getByRole('radio', 'تالفة')).toBeChecked();
  await expect(result.getByRole('radiogroup', 'Online Parcel Vase 3').getByRole('radio', 'ناقصة')).toBeChecked();
  await expect(result.getByRole('button', 'تأكيد استلام الطرد')).toHaveCount(0);
  await expect(result).toContainText('استلمه Online Manager');
  await app.screenshot('online-order-parcel-inspection');
});

test('a branch manager receives the parcel sent to the branch and sees the results', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  const list = await (async () => {
    await app.open('/store/returns');
    await expect(main.getByRole('tablist', 'أقسام الإرجاع')).toBeVisible({ timeout: 15_000 });
    return parcels(browser, 'store-manager');
  })();
  // Only parcels sent to this branch (E2ERefusedOrderSeeder sends one here too).
  expect(list.map((parcel) => parcel.destination.name)).toEqual(list.map(() => 'Damascene Art Downtown'));
  expect(list.map((parcel) => parcel.units[0].product_name)).toContain('Branch Parcel Bowl');
  expect(list.map((parcel) => parcel.units[0].product_name)).not.toContain('Online Parcel Vase');
  const bowl = byProduct(list, 'Branch Parcel Bowl');
  const awaiting = list.filter((parcel) => !parcel.received_at).length;
  await expect(main.getByRole('tab', /طرود المندوب/)).toHaveText(`طرود المندوب ${awaiting}`);

  // E2ERefusedOrderSeeder's note is highlighted only while inspecting that parcel.
  const note = 'العميل غيّر رأيه عند الباب';
  const noteUsesErrorColour = () => browser.evaluate(text => {
    const paragraph = [...document.querySelectorAll('main p')].find(p => p.textContent === text);
    if (!paragraph) throw new Error('Missing refusal note');
    const sample = document.createElement('span');
    sample.style.color = 'var(--danger)';
    paragraph.append(sample);
    const matches = getComputedStyle(paragraph).color === getComputedStyle(sample).color;
    sample.remove();
    return matches;
  }, note);
  await main.getByRole('tab', /^طرود المندوب/).tap();
  const notedRow = main.getByRole('listitem').filter({ hasText: note });
  await expect(notedRow).toBeVisible();
  expect.soft(await noteUsesErrorColour()).toBe(false);
  await notedRow.getByRole('button', /^استلام وفحص/).tap();
  await expect(main.getByRole('heading', /^فحص الطرد /)).toBeVisible();
  await expect(main.getByText(note, { exact: true })).toBeVisible();
  expect.soft(await noteUsesErrorColour()).toBe(true);

  // The notification link opens the inspection directly.
  await app.open(`/store/returns?section=parcels&open=${bowl.id}`);
  const card = main;
  await expect(card.getByRole('heading', `فحص الطرد ${bowl.order_number}`)).toBeVisible({ timeout: 15_000 });
  await card.getByRole('radiogroup', 'Branch Parcel Bowl 1').getByRole('radio', 'سليمة').tap();
  await card.getByRole('radiogroup', 'Branch Parcel Bowl 2').getByRole('radio', 'تالفة').tap();
  const payment = card.getByLabel('المبلغ المدفوع للمندوب (USD)');
  await expect(payment).toHaveValue('');
  await expectCourierFieldSize(browser);
  await expect(card).toContainText('سعر التوصيل المتفق عليه: $12.50');
  await app.screenshot('branch-parcel-courier-empty');
  await payment.fill('\u0661\u0662\u0665\u0660\u066b\u0665\u0660');
  await expect(payment).toHaveValue('1250.50');
  // A sum far above the agreed price is taken, and said before it is paid.
  await expect(card).toContainText('أعلى من السعر المتفق عليه بـ $1,238');
  const receive = new RegExp(`/api/store-manager/refused-parcels/${bowl.id}/receive$`);
  const toasts = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await browser.route(receive, (route) => route.fulfill({ status: 500, json: {} }));
  await card.getByRole('button', 'تأكيد استلام الطرد').tap();
  await expect(toasts).toBeVisible();
  await expect(toasts).toContainText('حدث خطأ في الخادم');
  await toasts.getByRole('button', 'إغلاق الإشعار').tap();
  await expect(toasts).toHaveCount(0);
  await browser.unroute(receive);
  await expect(payment).toHaveValue('1250.50');
  const [receipt] = await Promise.all([
    browser.waitForResponse(receive),
    card.getByRole('button', 'تأكيد استلام الطرد').tap(),
  ]);
  expect(receipt.status).toBe(200);
  await expect(toasts).toContainText('تم استلام الطرد وتسجيل الفحص');
  await expect(card).toContainText('دفعنا للمندوب: $1,250.50');
  await expect(card).not.toContainText('$1,250.00');
  await app.screenshot('branch-parcel-courier-recorded');
  await choosePreference(screen, 'اللغة', 'English');
  await expect(card).toContainText('We paid the courier: $1,250.50');
  await choosePreference(screen, 'Language', 'العربية');
  await expect(card.getByRole('status').filter({ hasText: 'تم استلام الطرد وتسجيل الفحص' })).toBeVisible({ timeout: 10_000 });

  await card.getByRole('button', 'رجوع').tap();
  await expect(main.getByRole('listitem').filter({ hasText: bowl.order_number })).toContainText('استُلم');
  await expect(main.getByText('بطريقها إلى فرعك', { exact: false })).toHaveCount(awaiting > 1 ? 1 : 0);

  // The damaged piece is in this branch's damaged stock, with its reason.
  await main.getByRole('tab', /^التالف/).tap();
  const damaged = main.getByRole('region', /^سجل التالف المشترك/).getByRole('listitem').filter({ hasText: 'Branch Parcel Bowl' });
  await expect(damaged).toContainText('رفض عند الاستلام', { timeout: 10_000 });
});
