// The customer site as the staff tests meet it, in Arabic: a customer signs in, opens an order and signs out.
// Its own tests have more of it (customer-guest/tests/support/).

/** Signs a customer in from «طلباتي», which asks a visitor for it and opens again afterwards. */
export async function signInToOrders({ app, browser, screen, expect }, customer) {
  const main = screen.getByRole('main');
  await app.open('/orders');
  await main.getByRole('link', 'تسجيل الدخول').tap({ timeout: 15_000 });
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('banner').getByRole('button', /^حسابي: /)).toBeVisible({ timeout: 15_000 });
  await expect(browser).toHaveURL('/orders');
}

/** Opens a delivered order from «طلباتي» by the pattern of its number, and gives the number back. */
export async function openDeliveredOrder({ screen, expect }, pattern: RegExp): Promise<string> {
  const main = screen.getByRole('main');
  const row = main.getByRole('region', 'طلبات سابقة').getByRole('listitem').filter({ hasText: pattern });
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  await expect(row).toContainText('تم التسليم');
  const number = (await row.textContent()).match(pattern)![0];
  await row.getByRole('link').tap();
  await expect(main.getByRole('heading', 'وصلك طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(receipt(screen)).toContainText(number);
  return number;
}

/** The paper on an order's page: its number, its products and what they cost. */
export const receipt = (screen, name = 'إيصال الطلب') => screen.getByRole('main').getByRole('region', name);

export async function signOutOfStorefront({ screen, expect }) {
  const banner = screen.getByRole('banner');
  await banner.getByRole('button', /^حسابي: /).tap();
  await banner.getByRole('button', 'تسجيل الخروج').tap();
  await expect(banner.getByRole('button', 'الحساب', { exact: true })).toBeVisible({ timeout: 10_000 });
}
