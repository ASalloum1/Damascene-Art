import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

type Order = { id: number; order_number: string; items: Array<{ product_name: string }> };

// #303: E2ERefusalCountSeeder's customer (Nour Haddad) refused one parcel without a defect
// («Refusal Count Bowl») and one with a defect («Refusal Count Jug»), through the real refuse
// service. Only the first counts.

/** The «مرات الرفض بلا عيب» pills inside `selector`: [text, data-flagged]. */
function pills(browser, selector: string) {
  return browser.evaluate((scope) =>
    [...(document.querySelector(scope)?.querySelectorAll('.refusal-count') ?? [])]
      .map((pill) => [pill.textContent?.trim(), pill.getAttribute('data-flagged')]), selector);
}

test('the online manager sees a customer\'s refusals without defect in the order details and the customer profile', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/orders?tab=orders');
  const main = screen.getByRole('main');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/online-manager/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const bowl = orders.find((order) => order.items.some((item) => item.product_name === 'Refusal Count Bowl'))!;

  // The order details' customer head (GET /api/online-manager/orders).
  await app.open(`/store/orders?tab=orders&open=${bowl.id}`);
  const details = main.getByRole('article', `تفاصيل الطلب ${bowl.order_number}`);
  await expect(details.getByText('مرات الرفض بلا عيب')).toBeVisible({ timeout: 15_000 });
  expect(await pills(browser, 'main .slip-contact')).toEqual([['مرات الرفض بلا عيب1', 'true']]);
  await app.screenshot('online-order-refusal-count');

  // «بيانات الزبون» opened from the order shows the same count beside the name.
  await details.getByRole('button', /Nour Haddad/).tap();
  const profile = screen.getByRole('dialog', 'بيانات الزبون');
  await expect(profile.getByText('مرات الرفض بلا عيب')).toBeVisible({ timeout: 10_000 });
  expect(await pills(browser, 'dialog[open] .od-customer-profile')).toEqual([['مرات الرفض بلا عيب1', 'true']]);
  await app.screenshot('online-customer-refusal-count');
});
