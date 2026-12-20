import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';

// #297/#301: an order refused at delivery is stopped and is not a received order.
// backend/database/seeders/E2ERefusedOrderSeeder.php gives refused-order@example.com one Wall Hanging
// order that went through checkout, «شحن» and «رفض عند الاستلام» in the real services.
const PRODUCT = 'Wall Hanging';
const PAST = /^طلبات سابقة/;
const VIEW = /^عرض الطلب ORD-/;

async function signIn(screen: Screen, user = 'refusedOrder') {
  const account = credentials.user(user);
  const header = screen.getByRole('banner');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('button', 'تسجيل الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible({ timeout: 10_000 });
}

test('a refused order shows its status and the stopped banner and offers no review or return', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await signIn(screen);
  await app.open('/orders');

  // «طلباتي»: the order is past, reads «مرفوض عند الاستلام» and offers no store rating.
  const row = main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: PRODUCT });
  await expect(row).toContainText('مرفوض عند الاستلام', { timeout: 10_000 });
  await expect(row.getByRole('button', 'قيّم تعاملك مع المتجر')).toHaveCount(0);

  // The order page: the stopped banner in place of the tracking steps, and no return request.
  await row.getByRole('button', VIEW).tap();
  await expect(main.getByRole('heading', /^الطلب ORD-/)).toBeVisible({ timeout: 10_000 });
  const banner = main.getByRole('status').filter({ hasText: 'هذا الطلب مرفوض عند الاستلام' });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('لن تتقدم حالته بعد الآن.');
  await expect(main.getByRole('list', /^مراحل الطلب/)).toHaveCount(0);
  await expect(main.getByRole('button', 'طلب إرجاع اختياري')).toHaveCount(0);
  await expect(main.getByText(/مهلة الإرجاع/)).toHaveCount(0);
  await app.screenshot('customer-refused-order');

  // The product page: refusing the parcel is not receiving it, so no review form.
  const header = screen.getByRole('banner');
  await header.getByRole('searchbox', 'البحث').press('Enter');
  await main.getByLabel('ابحث عن منتج').fill(PRODUCT);
  await main.getByRole('button', 'بحث').tap();
  await main.getByRole('button', PRODUCT).tap();
  await expect(main.getByRole('heading', PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  const own = main.getByRole('region', 'أضف تقييمك');
  await expect(own.getByText('التقييم بعد الاستلام')).toBeVisible({ timeout: 10_000 });
  await expect(own.getByRole('button', 'إرسال التقييم')).toHaveCount(0);
});

// E2ERefusalCountSeeder ships both $45 orders for $12.50 before recording each refusal.
test('only a refusal without a defect shows the courier charge, never a grand total', async ({ app, screen }) => {
  await app.open('/');
  await signIn(screen, 'refusalCount');
  const main = screen.getByRole('main');
  for (const [product, paysCourier] of [['Refusal Count Bowl', true], ['Refusal Count Jug', false]] as const) {
    await app.open('/orders');
    const row = main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: product });
    await expect(row).toContainText('مرفوض عند الاستلام');
    const charge = row.getByText('$12.50 للمندوب عند الاستلام');
    if (paysCourier) await expect.soft(charge).toBeVisible();
    else await expect.soft(row).not.toContainText('$12.50');

    await row.getByRole('button', VIEW).tap();
    const summary = main.getByRole('region', 'الملخص');
    await expect(summary).toContainText('$45.00');
    if (paysCourier) await expect.soft(summary).toContainText(/الشحن \(للمندوب\)\s*\$12\.50/);
    else await expect.soft(summary).not.toContainText(/للمندوب|\$12\.50/);
    await expect.soft(summary).not.toContainText(/المبلغ الكلي|\$57\.50/);
  }
});
