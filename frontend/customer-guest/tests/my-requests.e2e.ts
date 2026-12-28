import { test } from '@e2e-dev/web';
import type { App, Locator, Screen } from 'e2e';
import { expect } from 'e2e';
import { signInAs } from './support/account.ts';
import { budgetField, chooseCustomOrder, describeLine, next } from './support/customOrderForm.ts';
import { accountButton, readIn } from './support/header.ts';

// #253: the custom orders and wholesale requests a customer has sent stand in «طلباتي» among the orders: those on their
// way first, those that are over along their months. The accepted, rejected and closed requests and an open wholesale
// request are seeded by backend/database/seeders/E2ESpecialOrderStatesSeeder.php for their own customer: #260's admin
// decision actions write the same columns.

// The seeded wholesale request's organization (E2ESpecialOrderStatesSeeder::WHOLESALE_ORGANIZATION).
const ORGANIZATION = 'فندق الياسمين';
const STAGES = { ar: 'مراحل الطلب', en: 'The stages of the order' };

/** The orders that are on their way: each says what comes next. */
const going = (main: Locator) => main.getByRole('listitem').filter({ hasText: /(الخطوة التالية|Next step)/ });
/** The orders that are over. */
const past = (main: Locator) => main.getByRole('region', /^(طلبات سابقة|Past orders)$/).getByRole('listitem');
/** The paper of an opened request. */
const paper = (main: Locator, kind: string) => main.getByRole('region', new RegExp(`^${kind} #\\d+$`));

/** Signs in the customer with the seeded requests, on the page of their orders. */
async function openRequests(app: App, screen: Screen) {
  const main = screen.getByRole('main');
  await app.open('/orders');
  await main.getByRole('link', 'تسجيل الدخول').tap();
  await signInAs(screen, 'specialRequests');
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
  await expect(going(main)).toHaveCount(3, { timeout: 10_000 });
}

test('requests that did not load leave the regular orders on the page, and a retry brings them back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const route = '**/api/customers/special-orders';
  await browser.route(route, (request) => request.fulfill({ status: 500, json: { message: 'Internal error' } }));
  await app.open('/orders');
  const error = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل طلباتك المخصصة وطلبات الجملة.' });
  await expect(error).toBeVisible({ timeout: 10_000 });
  await expect(error).not.toContainText('Internal error');
  await expect(past(main).filter({ hasText: 'Mosaic Mirror' }).first()).toBeVisible();
  await browser.unroute(route);
  await error.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText(/Custom handcrafted mirror frame/).first()).toBeVisible({ timeout: 10_000 });
  await expect(error).toHaveCount(0);
});

test('a sent custom order stands among the orders on their way as «وصلنا طلبك», with what comes next and no price yet', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const wish = 'مزهرية نحاسية مطعّمة، ارتفاعها 40 سم';
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await describeLine(main, 1, wish);
  await next(main, 'الميزانية والصورة');
  await budgetField(main).fill('275');
  await next(main, 'مراجعة وإرسال');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;

  // Its own page first, from the page that thanks for it.
  await main.getByRole('link', 'افتح طلبي').tap();
  await expect(browser).toHaveURL(`/orders?request=${sent.id}`);
  await expect(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('نراجعه ونرسل لك السعر').first()).toBeVisible();
  await expect(paper(main, 'طلب مخصص')).toContainText(wish);
  await expect(paper(main, 'طلب مخصص')).toContainText(/ميزانيتك\s*\$275/);
  await expect(main.getByText(/السعر المتفق عليه/)).toHaveCount(0);

  // Then in the list, which opens it again.
  await main.getByRole('link', 'كل طلباتي').tap();
  await expect(browser).toHaveURL('/orders');
  const row = going(main).filter({ hasText: `#${sent.id}` });
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  await expect(row.getByRole('heading', 'وصلنا طلبك')).toBeVisible();
  await expect(row).toContainText('منتج واحد');
  await expect(row).toContainText('الخطوة التالية: نراجعه ونرسل لك السعر');
  await expect(row).not.toContainText('$');
  await expect(main.getByText('بانتظار الموافقة')).toHaveCount(0);
  await row.getByRole('link', `افتح الطلب #${sent.id}`).tap();
  await expect(browser).toHaveURL(`/orders?request=${sent.id}`);
});

test('the customer sees an accepted request with its price, and why a rejected one was refused; the staff\'s note on a closed one stays with them', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await openRequests(app, screen);

  // The newest first: accepted at $380 and being made. Then two that wait for the store.
  const rows = going(main);
  await expect(rows.nth(0).getByRole('heading', 'نعمل عليه')).toBeVisible();
  await expect(rows.nth(0)).toContainText('$380');
  await expect(rows.nth(0)).toContainText('3 منتجات');
  await expect(rows.nth(0)).toContainText('Mosaic Mirror');
  // «بانتظار التسعير» is a stage of the staff: the customer sees that the request arrived.
  await expect(rows.nth(1).getByRole('heading', 'وصلنا طلبك')).toBeVisible();
  await expect(rows.nth(2).getByRole('heading', 'وصلنا طلبك')).toBeVisible();
  await expect(rows.nth(2)).toContainText(/طلب جملة #\d+/);
  for (const index of [1, 2]) await expect(rows.nth(index)).not.toContainText('$');
  await expect(past(main)).toHaveCount(2);
  await expect(past(main).nth(0)).toContainText('مرفوض');
  await expect(past(main).nth(1)).toContainText('مغلق');
  await expect(main.getByText(/بانتظار/)).toHaveCount(0);
  // Owner rule (11 Dec 2026): every number uses 0-9, dates included; no ٠-٩ anywhere.
  await expect(main.getByText(/[٠-٩]/)).toHaveCount(0);

  // The accepted one: its stages with their days, the agreed price, and how to ask for a change.
  await rows.nth(0).getByRole('link', /^افتح الطلب/).tap();
  await expect(main.getByRole('heading', 'نعمل عليه', { level: 1 })).toBeVisible();
  const stages = main.getByRole('list', STAGES.ar).getByRole('listitem');
  await expect(stages).toHaveCount(4);
  await expect(stages.nth(1).getByRole('button')).toHaveAttribute('aria-current', 'step');
  await expect(stages.nth(0)).toContainText(/[0-9]/);
  await expect(paper(main, 'طلب مخصص')).toContainText(/السعر المتفق عليه\s*\$380/);
  await expect(paper(main, 'طلب مخصص')).toContainText('علبة مجوهرات خشبية مطعّمة بالصدف');
  await expect(main.getByRole('heading', 'سؤال، أو تريد الإلغاء؟')).toBeVisible();
  await expect(main.getByText(ORGANIZATION)).toHaveCount(0);

  // The rejected one says the store's reason.
  await main.getByRole('link', 'كل طلباتي').tap();
  await past(main).nth(0).getByRole('link').tap();
  await expect(main.getByRole('heading', 'لم نستطع قبول هذا الطلب', { level: 1 })).toBeVisible();
  await expect(main.getByText('التصميم المطلوب خارج ما تصنعه الورشة.')).toBeVisible();
  await expect(main.getByText(/السعر المتفق عليه/)).toHaveCount(0);

  // The closed one never shows the note that the staff wrote for themselves.
  await main.getByRole('link', 'كل طلباتي').tap();
  await past(main).nth(1).getByRole('link').tap();
  await expect(main.getByRole('heading', 'أُغلق هذا الطلب', { level: 1 })).toBeVisible();
  await expect(main.getByText('يسعدنا تواصلك معنا لأي استفسار.')).toBeVisible();
  await expect(main).not.toContainText('كان العميل يستفسر فقط');
  await expect(main.getByRole('heading', 'عندك سؤال؟')).toBeVisible();

  // The wholesale one: whom it is for and where it goes.
  await main.getByRole('link', 'كل طلباتي').tap();
  await rows.nth(2).getByRole('link', /^افتح الطلب/).tap();
  await expect(paper(main, 'طلب جملة')).toContainText(/Mosaic Mirror.*× 20/);
  await expect(main.getByText(ORGANIZATION, { exact: true })).toBeVisible();
  await expect(main.getByText('شعار الجهة على المنتجات')).toBeVisible();
});

test('the requests read in English too', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await openRequests(app, screen);
  await readIn(screen, 'en');
  const rows = going(main);
  await expect(rows.nth(0).getByRole('heading', 'We are working on it')).toBeVisible();
  await expect(rows.nth(0)).toContainText(/Custom order #\d+/);
  await expect(rows.nth(0)).toContainText('$380');
  await expect(rows.nth(1).getByRole('heading', 'We have your request')).toBeVisible();
  await expect(rows.nth(1)).toContainText('Next step: We read it and send you the price');
  await expect(rows.nth(2)).toContainText(/Wholesale request #\d+/);
  await expect(past(main).nth(0)).toContainText('Rejected');
  await expect(past(main).nth(1)).toContainText('Closed');

  await rows.nth(0).getByRole('link', /^Open the order/).tap();
  await expect(main.getByRole('list', STAGES.en).getByRole('listitem')).toHaveCount(4);
  await expect(paper(main, 'Custom order')).toContainText(/The agreed price\s*\$380/);
  // What the customer typed keeps its own direction on an English page.
  expect(await browser.evaluate(() => [...document.querySelectorAll('.mo-bought em')].map((one) => getComputedStyle(one).direction))).toEqual(['rtl', 'rtl']);
  await main.getByRole('link', 'All my orders').tap();
  await past(main).nth(1).getByRole('link').tap();
  await expect(main.getByText('We are happy to help with any questions.')).toBeVisible();
});

test('a closed request leads to a message about that request', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await openRequests(app, screen);
  await past(main).nth(1).getByRole('link').tap();
  await expect(main.getByRole('heading', 'أُغلق هذا الطلب', { level: 1 })).toBeVisible();
  const number = new URL(await browser.url()).searchParams.get('request');
  await main.getByRole('link', 'اكتب لنا رسالة من الموقع').tap();
  await expect(browser).toHaveURL(`/contact?request=${number}`);
  // The message is already about it: nothing to look up or choose.
  await expect(main.getByRole('radio', 'طلب مخصص')).toBeChecked({ timeout: 15_000 });
  await expect(main.getByRole('combobox')).toHaveValue(number!);
});
