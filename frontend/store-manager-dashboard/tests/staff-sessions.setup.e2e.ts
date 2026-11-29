import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test.setup('save store and online manager sessions', { sessions: ['store-manager', 'online-manager'] }, async ({ app, browser, screen, session }) => {
  const personas = [
    { credential: 'manager', session: 'store-manager', navigation: 'إدارة المنتجات' },
    { credential: 'online', session: 'online-manager', navigation: 'طلبات الأونلاين' },
  ] as const;

  for (const [index, persona] of personas.entries()) {
    if (index > 0) await browser.clearCookies();
    await app.open('/staff/login');
    await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();

    const account = credentials.user(persona.credential);
    await screen.getByLabel('البريد الإلكتروني').fill(account.username);
    await screen.getByLabel('كلمة المرور').fill(account.password);
    await screen.getByRole('button', 'تسجيل الدخول').tap();

    await expect(browser).toHaveURL('/store/');
    await expect(screen.getByRole('navigation', 'القائمة الرئيسية')
      .getByRole('button', persona.navigation)).toBeVisible({ timeout: 15_000 });

    const cookies = await browser.cookies();
    expect(cookies.find((cookie) => cookie.name === 'damascene_staff_session')?.httpOnly).toBe(true);
    expect(cookies.find((cookie) => cookie.name === 'XSRF-STAFF')?.httpOnly).toBe(false);
    await session.save(persona.session);
  }
});
