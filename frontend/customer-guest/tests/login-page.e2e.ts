import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('the sign-in page offers only what works: no forgotten-password or social sign-in buttons', async ({ app, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await expect(main.getByRole('button', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  // The server has no route behind any of them.
  await expect(main.getByRole('button', 'نسيت كلمة المرور؟')).toHaveCount(0);
  await expect(main.getByRole('button', 'Google')).toHaveCount(0);
  await expect(main.getByRole('button', 'Facebook')).toHaveCount(0);
});
