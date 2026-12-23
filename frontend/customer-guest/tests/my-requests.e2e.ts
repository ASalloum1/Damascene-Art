import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { chooseCustomOrder, describeLine, next, pickProduct } from './support/customOrderForm.ts';

// #253, #250 C at b8ba9f03. Only the outer list items are requests, the nested ones are stages.
// The accepted, rejected and closed requests and an open wholesale request are seeded by
// backend/database/seeders/E2ESpecialOrderStatesSeeder.php for their own customer:
// #260's admin decision actions write the same columns.

// The seeded wholesale request's organization (E2ESpecialOrderStatesSeeder::WHOLESALE_ORGANIZATION).
const ORGANIZATION = 'فندق الياسمين';

const BLOCK = /^الطلبات المخصصة وطلبات الجملة/;

function requestCards(block) {
  return block.getByRole('listitem').filter({ hasText: /(?:طلب مخصص|طلب جملة|Custom order|Wholesale request)\s*#\d+/ });
}

function requestsBlock(main) {
  return main.getByRole('region', BLOCK);
}

function requestRow(main, label: string) {
  return requestCards(requestsBlock(main)).filter({ hasText: label });
}

async function signIn(screen, credential: 'specialRequests') {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user(credential);
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('button', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible({ timeout: 10_000 });
}

test('retrying failed requests restores their cards without losing regular orders', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const route = '**/api/customers/special-orders';
  await browser.route(route, (request) => request.fulfill({ status: 500, json: { message: 'Internal error' } }));
  await app.open('/orders');
  const error = requestsBlock(main).getByRole('alert');
  await expect(error).toBeVisible({ timeout: 10_000 });
  await expect(error).not.toContainText('Internal error');
  await expect(main.getByRole('region', /^طلبات سابقة/).getByText('Mosaic Mirror')).toBeVisible();
  await browser.unroute(route);
  await error.getByRole('button', 'إعادة المحاولة').tap();
  await expect(requestsBlock(main).getByText('Custom handcrafted mirror frame')).toBeVisible({ timeout: 10_000 });
  await expect(error).toHaveCount(0);
});

test('a sent custom order shows in «طلباتي» as «بانتظار الموافقة», with no details view', { session: 'customer' }, async ({ app, browser, screen }) => {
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
  await expect(row.getByRole('list', 'بانتظار الموافقة').getByRole('listitem').first()).toHaveAttribute('aria-current', 'step');
  await expect(row).toContainText('منتج واحد');
  await expect(row.getByText('مزهرية نحاسية مطعّمة، ارتفاعها 40 سم')).toBeVisible();

  // #245 (owner, approved row at 98790447): no «عرض التفاصيل», and no price before the decision.
  await expect(row.getByRole('button')).toHaveCount(0);
  await expect(row.getByText(/السعر المتفق عليه/)).toHaveCount(0);
});

test('the customer sees an accepted request «قيد التجهيز» with its price, and rejected and closed ones as such', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'specialRequests');
  await app.open('/orders');
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });

  const rows = requestCards(requestsBlock(main));
  await expect(rows).toHaveCount(5, { timeout: 10_000 });

  // The newest, accepted at $380 and being prepared.
  const accepted = rows.nth(0);
  const progress = accepted.getByRole('list', 'قيد التجهيز');
  await expect(progress.getByRole('listitem')).toHaveCount(4);
  await expect(progress.getByRole('listitem').nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(progress.getByRole('listitem').nth(1)).toContainText(/[0-9]/);
  await expect(accepted.getByText('السعر المتفق عليه: $380', { exact: true })).toBeVisible();
  await expect(accepted.getByText('Mosaic Mirror')).toBeVisible();
  await expect(accepted.getByText('علبة مجوهرات خشبية مطعّمة بالصدف')).toBeVisible();
  await expect(accepted).toContainText('منتجان');
  await expect(rows.nth(1).getByText('مرفوض', { exact: true })).toBeVisible();
  await expect(rows.nth(2).getByText('مغلق', { exact: true })).toBeVisible();
  // «بانتظار التسعير» is a follow-up stage: the customer sees «بانتظار الموافقة».
  await expect(rows.nth(3).getByRole('list', 'بانتظار الموافقة')).toBeVisible();
  await expect(requestsBlock(main).getByText('بانتظار التسعير')).toHaveCount(0);
  // The oldest, a wholesale request: its row names the organization, as the prototype does.
  const wholesale = rows.nth(4);
  await expect(wholesale.getByText(/^طلب جملة #\d+$/)).toBeVisible();
  await expect(wholesale.getByRole('list', 'بانتظار الموافقة').getByRole('listitem').first()).toHaveAttribute('aria-current', 'step');
  await expect(wholesale.getByText('Mosaic Mirror')).toBeVisible();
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
  await expect(accepted.getByText(/^\d{1,2} \S.* \d{4} · منتجان$/)).toBeVisible();
  await expect(requestsBlock(main).getByText(/[٠-٩]/)).toHaveCount(0);

  // #245 (owner): no «عرض التفاصيل» on any row; the row is the whole request.
  await expect(requestsBlock(main).getByRole('button')).toHaveCount(0);
});

test('the requests block reads in English too', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'specialRequests');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await app.open('/orders');

  const block = main.getByRole('region', /^Custom orders and wholesale requests/);
  await expect(block).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'My orders')).toBeVisible();
  await expect(browser.locator('main [lang="en"][dir="ltr"]').getByRole('region', /^Custom orders and wholesale requests/)).toBeVisible();
  const rows = requestCards(block);
  await expect(rows).toHaveCount(5, { timeout: 10_000 });
  await expect(rows.nth(0).getByRole('list', 'Preparing').getByText(/^Being prepared/)).toBeVisible();
  await expect(rows.nth(0).getByText('Agreed price: $380', { exact: true })).toBeVisible();
  await expect(rows.nth(1).getByText('Rejected')).toBeVisible();
  await expect(rows.nth(2).getByText('Closed')).toBeVisible();
  await expect(rows.nth(3).getByRole('list', 'Awaiting approval')).toBeVisible();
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
  const closed = requestCards(requestsBlock(main)).nth(2);
  await expect(closed.getByText('مغلق', { exact: true })).toBeVisible({ timeout: 10_000 });
  await closed.getByRole('link', 'تواصل معنا').tap();
  await expect(browser).toHaveURL('/contact');
  await expect(screen.getByRole('main').getByRole('complementary', /^محادثاتك/)).toBeVisible({ timeout: 15_000 });
});
