import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test.setup('save a customer session on the round dataset', { sessions: ['customer'] }, async ({ app, screen, session }) => {
  const customer = credentials.user('customer');
  const main = screen.getByRole('main');
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول قائمة الحساب').tap();
  await screen.getByRole('banner').getByRole('button', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 15_000 });
  await session.save('customer');
});
