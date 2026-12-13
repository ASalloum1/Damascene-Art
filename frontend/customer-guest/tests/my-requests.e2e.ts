import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { chooseCustomOrder, describeLine, next, pickProduct } from './support/customOrderForm.ts';

// #261: custom orders and wholesale requests in «طلباتي» (prototype #244 design C,
// `/orders?variant=C` at 59788eac), read from GET /api/customers/special-orders.
// The accepted, rejected and closed requests and an open wholesale request are seeded by
// backend/database/seeders/E2ESpecialOrderStatesSeeder.php for their own customer:
// #260's admin decision actions write the same columns.

// The seeded wholesale request's organization (E2ESpecialOrderStatesSeeder::WHOLESALE_ORGANIZATION).
const ORGANIZATION = 'فندق الياسمين';

const BLOCK = 'الطلبات المخصصة وطلبات الجملة';

function requestsBlock(main) {
  return main.getByRole('region', BLOCK);
}

function requestRow(main, label: string) {
  return requestsBlock(main).getByRole('listitem').filter({ hasText: label });
}

async function signIn(screen, credential: 'specialRequests') {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user(credential);
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
}

test('a sent custom order shows in «طلباتي» as «بانتظار الموافقة», with its lines and budget', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await pickProduct(screen, main, 1, 'أخرى');
  await describeLine(main, 1, 'مزهرية نحاسية مطعّمة، ارتفاعها 40 سم');
  await next(main, 'الميزانية والصورة');
  await main.getByLabel('الميزانية التقريبية ($)').fill('275');
  await next(main, 'مراجعة وإرسال');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;
  const label = `طلب مخصص #${sent.id}`;

  await main.getByRole('button', 'عرض طلباتي').tap();
  await expect(browser).toHaveURL('/orders');
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  const row = requestRow(main, label);
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  await expect(row.getByText('بانتظار الموافقة')).toBeVisible();
  await expect(row.getByText('منتج واحد')).toBeVisible();

  await row.getByRole('button', `عرض تفاصيل ${label}`).tap();
  await expect(browser).toHaveURL(`/orders/requests/${sent.id}`);
  const details = main.getByRole('region', label);
  await expect(details.getByRole('heading', label)).toBeVisible({ timeout: 10_000 });
  await expect(details.getByText('بانتظار الموافقة')).toBeVisible();
  await expect(details.getByRole('list', 'المنتجات').getByText('مزهرية نحاسية مطعّمة، ارتفاعها 40 سم')).toBeVisible();
  await expect(details.getByText('275 $')).toBeVisible();
  // No price is agreed before the decision.
  await expect(details.getByText('السعر المتفق عليه')).toHaveCount(0);

  await details.getByRole('button', 'العودة إلى الطلبات').tap();
  await expect(browser).toHaveURL('/orders');
  await expect(requestRow(main, label)).toHaveCount(1, { timeout: 10_000 });
});

test('the customer sees an accepted request «قيد التجهيز» with its price, and rejected and closed ones as such', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'specialRequests');
  await app.open('/orders');
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });

  const rows = requestsBlock(main).getByRole('listitem');
  await expect(rows).toHaveCount(5, { timeout: 10_000 });

  // The newest, accepted at 380 $ and being prepared.
  const accepted = rows.nth(0);
  await expect(accepted.getByText('قيد التجهيز')).toBeVisible();
  await expect(accepted.getByText('السعر المتفق عليه: 380 $')).toBeVisible();
  await expect(accepted.getByText('منتجان')).toBeVisible();
  await expect(rows.nth(1).getByText('مرفوض', { exact: true })).toBeVisible();
  await expect(rows.nth(2).getByText('مغلق', { exact: true })).toBeVisible();
  // «بانتظار التسعير» is a follow-up stage: the customer sees «بانتظار الموافقة».
  await expect(rows.nth(3).getByText('بانتظار الموافقة')).toBeVisible();
  await expect(requestsBlock(main).getByText('بانتظار التسعير')).toHaveCount(0);
  // The oldest, a wholesale request: its row names the organization, as the prototype does.
  const wholesale = rows.nth(4);
  await expect(wholesale.getByText(/^طلب جملة #\d+$/)).toBeVisible();
  await expect(wholesale.getByText('بانتظار الموافقة')).toBeVisible();
  await expect(wholesale.getByText(ORGANIZATION, { exact: true })).toBeVisible();
  await expect(rows.nth(0).getByText(ORGANIZATION)).toHaveCount(0);
  for (const index of [1, 2, 3, 4]) {
    await expect(rows.nth(index).getByText(/السعر المتفق عليه/)).toHaveCount(0);
  }
  // #245 (decisions 69, 28, 68; prototype round 3 at 98790447): a rejected request shows the
  // admin's reason; a closed one shows the approved line, never the staff's closing note; an
  // accepted one being prepared says to contact us to cancel. Each «تواصل معنا» opens messages.
  await expect(rows.nth(1).getByText('سبب الرفض:')).toBeVisible();
  await expect(rows.nth(1).getByText('التصميم المطلوب خارج ما تصنعه الورشة.')).toBeVisible();
  await expect(rows.nth(2).getByText(/^تم إغلاق هذا الطلب\. يسعدنا تواصلك معنا لأي استفسار\./)).toBeVisible();
  await expect(rows.nth(2).getByRole('link', 'تواصل معنا')).toBeVisible();
  await expect(requestsBlock(main).getByText('كان الزبون يستفسر فقط، ولم يطلب المتابعة.')).toHaveCount(0);
  await expect(accepted.getByText(/^لإلغاء الطلب،/)).toBeVisible();
  await expect(accepted.getByRole('link', 'تواصل معنا')).toBeVisible();
  for (const index of [3, 4]) {
    await expect(rows.nth(index).getByRole('link', 'تواصل معنا')).toHaveCount(0);
    await expect(rows.nth(index).getByText(/سبب الرفض|تم إغلاق هذا الطلب|لإلغاء الطلب/)).toHaveCount(0);
  }
  // Owner rule (11 Dec 2026): every number uses 0-9, dates included; no ٠-٩ anywhere.
  await expect(accepted.getByText(/^\d{1,2} \S.* \d{4}$/)).toBeVisible();
  await expect(requestsBlock(main).getByText(/[٠-٩]/)).toHaveCount(0);

  await accepted.getByRole('button', /^عرض تفاصيل طلب مخصص #\d+$/).tap();
  await expect(browser).toHaveURL(/\/orders\/requests\/\d+$/);
  const details = main.getByRole('region', /^طلب مخصص #\d+$/);
  await expect(details.getByText('قيد التجهيز')).toBeVisible({ timeout: 10_000 });
  await expect(details.getByText('380 $')).toBeVisible();
  await expect(details.getByText('400 $')).toBeVisible();
  await expect(details.getByText(/[٠-٩]/)).toHaveCount(0);
  const lines = details.getByRole('list', 'المنتجات');
  await expect(lines.getByRole('listitem')).toHaveCount(2);
  await expect(lines.getByRole('listitem').nth(0).getByText('Mosaic Mirror')).toBeVisible();
  await expect(lines.getByRole('listitem').nth(0).getByText('بإطار أعرض وألوان أهدأ')).toBeVisible();
  await expect(lines.getByRole('listitem').nth(1).getByText('أخرى')).toBeVisible();
  const photo = details.getByRole('img', 'الصورة المرجعية');
  await expect(photo).toBeVisible();
  const loaded = await browser.evaluate(async () => {
    const image = document.querySelector('main img[alt="الصورة المرجعية"]');
    if (!(image instanceof HTMLImageElement)) return false;
    await image.decode().catch(() => undefined);
    return image.complete && image.naturalWidth > 0;
  });
  expect(loaded).toBe(true);
});

test('the requests block reads in English too', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'specialRequests');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await app.open('/orders');

  const block = main.getByRole('region', 'Custom orders and wholesale requests');
  await expect(block).toBeVisible({ timeout: 10_000 });
  await expect(block).toHaveAttribute('lang', 'en');
  const rows = block.getByRole('listitem');
  await expect(rows).toHaveCount(5, { timeout: 10_000 });
  await expect(rows.nth(0).getByText('Preparing')).toBeVisible();
  await expect(rows.nth(0).getByText('Agreed price: 380 $')).toBeVisible();
  await expect(rows.nth(1).getByText('Rejected')).toBeVisible();
  await expect(rows.nth(2).getByText('Closed')).toBeVisible();
  await expect(rows.nth(3).getByText('Awaiting approval')).toBeVisible();
  await expect(rows.nth(0).getByText(/^Custom order #\d+$/)).toBeVisible();
  await expect(rows.nth(4).getByText(/^Wholesale request #\d+$/)).toBeVisible();
  await expect(rows.nth(4).getByText(ORGANIZATION, { exact: true })).toBeVisible();
  await expect(rows.nth(1).getByText('Reason:')).toBeVisible();
  await expect(rows.nth(2).getByText(/^This request was closed\. We're happy to help with any questions\./)).toBeVisible();
  await expect(rows.nth(2).getByRole('link', 'Contact us')).toBeVisible();
  await expect(rows.nth(0).getByText(/^To cancel this request,/)).toBeVisible();
  await expect(rows.nth(0).getByRole('link', 'contact us')).toBeVisible();
});

test('«تواصل معنا» under a closed request opens the messages', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'specialRequests');
  await app.open('/orders');
  const closed = requestsBlock(main).getByRole('listitem').nth(2);
  await expect(closed.getByText('مغلق', { exact: true })).toBeVisible({ timeout: 10_000 });
  await closed.getByRole('link', 'تواصل معنا').tap();
  await expect(browser).toHaveURL('/contact');
  await expect(screen.getByRole('tab', /محادثات الدعم/)).toBeVisible({ timeout: 15_000 });
});
