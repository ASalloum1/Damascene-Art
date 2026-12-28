import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { askReturn, orderTitle, pastOrder, receipt, signInToOrders } from './support/orders.ts';

// #297/#301: an order refused at delivery is stopped and is not a received order.
// backend/database/seeders/E2ERefusedOrderSeeder.php gives refused-order@example.com one Wall Hanging
// order that went through checkout, «شحن» and «رفض عند الاستلام» in the real services.
const PRODUCT = 'Wall Hanging';

test('a refused order says that it was not accepted and offers no review or return', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await signInToOrders(app, screen, 'refusedOrder');

  // «طلباتي»: the order is past, reads «مرفوض عند الاستلام», and its day is the one it was ordered.
  const row = pastOrder(screen, PRODUCT);
  await expect.soft(row).toContainText(/مرفوض عند الاستلام، طُلب في [0-9]/);

  // The order page: what happened in place of the stages, no rating of the store, and no return request.
  await row.getByRole('link').tap();
  await expect(orderTitle(screen, 'لم يُستلم هذا الطلب')).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByText('رُفض عند التوصيل، ولن تتقدم حالته بعد الآن.')).toBeVisible();
  await expect(receipt(screen)).toContainText(PRODUCT);
  await expect.soft(main.getByRole('list', 'مراحل الطلب')).toHaveCount(0);
  await expect.soft(main.getByRole('button', 'قيّم تعاملك مع المتجر')).toHaveCount(0);
  await expect.soft(askReturn(screen)).toHaveCount(0);
  await expect.soft(main.getByText(/مهلة الإرجاع/)).toHaveCount(0);
  await app.screenshot('customer-refused-order');

  // The product page: refusing the parcel is not receiving it, so no way to write a review.
  await receipt(screen).getByRole('link').filter({ hasText: PRODUCT }).tap();
  await expect(main.getByRole('heading', PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByText('يمكنك تقييم هذا المنتج بعد استلام طلب يحتويه.')).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('button', 'اكتب رأيك')).toHaveCount(0);
});

// E2ERefusalCountSeeder ships both $45 orders for $12.50 before recording each refusal.
test('neither refusal reason shows the courier charge or a grand total', async ({ app, screen }) => {
  await signInToOrders(app, screen, 'refusalCount');
  for (const product of ['Refusal Count Bowl', 'Refusal Count Jug']) {
    await app.open('/orders');
    const row = pastOrder(screen, product);
    await expect(row).toContainText('مرفوض عند الاستلام', { timeout: 10_000 });
    await expect.soft(row).toContainText(/\$45(?![\d.])/);
    await expect.soft(row).not.toContainText(/للمندوب|\$12\.50/);

    await row.getByRole('link').tap();
    await expect(receipt(screen)).toContainText(/الإجمالي\s*\$45(?![\d.])/, { timeout: 10_000 });
    await expect.soft(receipt(screen)).not.toContainText(/للمندوب|\$12\.50/);
    await expect.soft(receipt(screen)).not.toContainText(/المبلغ الكلي|\$57\.50/);
  }
});
