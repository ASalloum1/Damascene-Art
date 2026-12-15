// Scratch capture for #166 final QA (spec #157), customer side. Run from frontend/customer-guest:
//
//   cp ../../docs/qa/spec-157-design-conformance/166/capture-customer.e2e.ts tests/zz-166-capture.e2e.ts
//   E2E_DATABASE_PATH=/tmp/<fresh>.sqlite ~/.local/share/damascene-art/e2e-slot.sh timeout 45m \
//     npx e2e run tests/zz-166-capture.e2e.ts --retries 0 --exclude-tag live-model
//   rm tests/zz-166-capture.e2e.ts
//
// The customer signs in through the real login and opens a real support thread through the API.
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { customerRequest } from './support/customer-api.ts';

test('capture the #166 Contact composer and live pill', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/login');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'light');
  });
  await app.open('/login');
  await screen.getByLabel('البريد الإلكتروني').fill(customer.username);
  await screen.getByLabel('كلمة المرور').fill(customer.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/account', { timeout: 15_000 });

  const created = await customerRequest(browser, '/api/customers/support-conversations', 'POST', {
    subject: 'استفسار عن طلب الفانوس النحاسي',
    body: 'مرحباً، هل يمكنني تغيير لون الفانوس قبل الشحن؟',
  });
  expect(created.status).toBe(201);

  await app.open('/contact');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', /استفسار عن طلب الفانوس النحاسي/).first().tap();
  await expect(screen.getByText('مرحباً، هل يمكنني تغيير لون الفانوس قبل الشحن؟').first()).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('ردّك').fill('شكراً لكم، أفضّل اللون الأخضر الداكن.');
  await app.screenshot('contact-thread-ar-light-1440');
});
