import { chromium } from 'playwright-core';

/** A second person's page in a browser of its own, signed in through the staff form. The admin lands in the Admin panel. */
export async function openPeer(origin: string, user: { username: string }) {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${origin}/staff/login`);
  await page.getByLabel('البريد الإلكتروني').fill(user.username);
  await page.getByLabel('كلمة المرور').fill('password123');
  await page.getByRole('button', { name: 'تسجيل الدخول' }).click();
  await page.waitForURL(/\/(store|admin)\/$/, { timeout: 15_000 });
  return { page, close: () => browser.close() };
}
