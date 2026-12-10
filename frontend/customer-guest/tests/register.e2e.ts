import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// #243: registering with an email that already has an account. The server
// answers 422 «Validation failed.» with errors.email; the page names the
// email problem in the page's language and never shows the server's text.
test('registering with a taken email explains it in Arabic and in English', async ({ app, screen }) => {
  const taken = credentials.user('customer').username;
  const main = screen.getByRole('main');

  await app.open('/register');
  await main.getByLabel('الاسم الأول').fill('Huda');
  await main.getByLabel('اسم العائلة').fill('Haddad');
  await main.getByLabel('البريد الإلكتروني').fill(taken);
  await main.getByLabel('رقم الهاتف').fill('0999000243');
  await main.getByLabel('العنوان').fill('Damascus');
  // A throwaway password: the account is never created.
  await main.getByLabel('كلمة المرور').fill('Register-243-taken');
  await main.getByLabel('تأكيد كلمة المرور').fill('Register-243-taken');
  await main.getByRole('button', 'إنشاء حساب').tap();

  await expect(main.getByRole('alert')).toHaveText('هذا البريد الإلكتروني مسجّل مسبقاً، سجّل الدخول أو استخدم بريداً آخر.', { timeout: 10_000 });
  await expect(main).not.toContainText('Validation failed');

  await main.getByLabel('اللغة').selectOption({ value: 'en' });
  await main.getByRole('button', 'Create account').tap();
  await expect(main.getByRole('alert')).toHaveText('This email is already registered. Sign in or use another email.', { timeout: 10_000 });
  await expect(main).not.toContainText('Validation failed');
});
