import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';
import { popupHead } from '../../tests/support/staffPopupLine.mjs';

test('staff popups outside the daily log have one plain head, and rounded corners unless they stand along the edge', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const popups = [
    // Shared staff popup rule (staffDialogHeader.css).
    ['categories', async () => {
      await app.open('/categories');
      await main.getByRole('button', 'إضافة تصنيف').tap();
      return screen.getByRole('dialog', 'إضافة تصنيف جديد');
    }],
    // A popup that paints its title bar into its own insets.
    ['receivables', async () => {
      await app.open('/');
      const task = main.getByTestId('dashboard-task-settlements_with_shortfalls').filter({ hasText: 'BS-0002' });
      await task.getByTestId(/^open-task-detail-/).tap();
      return screen.getByRole('dialog', 'BS-0002');
    }],
    // Its title bar sits inside the dialog's form, not directly under the popup.
    ['special request', async () => {
      await app.open('/special-requests');
      await main.getByRole('button', 'أرسل السعر للعميل').first().tap();
      return screen.getByRole('dialog').filter({ hasText: 'أرسل السعر للعميل' });
    }],
    // An opened order stands as a panel along the edge of the screen, beside its list (sheet.css).
    ['orders desk panel', async () => {
      await app.open('/orders?tab=all-orders');
      await main.getByRole('button').filter({ hasText: 'Omar Khaled' }).filter({ hasText: 'Damascus Lantern' }).tap();
      return screen.getByRole('dialog', /^الطلب ORD-/);
    }],
    // An orders desk window, opened over that panel (desk.css).
    ['orders desk window', async () => {
      await screen.getByRole('dialog', /^الطلب ORD-/).getByRole('button', 'Omar Khaled').tap();
      return screen.getByRole('dialog', 'بيانات العميل');
    }],
  ] as const;
  // A reload closes any open popup, so the header menu can switch the theme back.
  const restoreLight = async () => {
    await app.open('/');
    await choosePreference(screen, 'المظهر', 'فاتح');
  };
  try {
    for (const theme of ['فاتح', 'داكن']) {
      await app.open('/');
      await choosePreference(screen, 'المظهر', theme);
      for (const [name, open] of popups) {
        await expect(await open()).toBeVisible({ timeout: 15_000 });
        await popupAtRest(browser);
        const popup = await browser.evaluate(popupHead);
        expect.soft(popup, `${name} ${theme}`).toEqual({
          line: '0px', frame: ['0px', '0px', '0px'], head: 'plain', corners: { rounded: name !== 'orders desk panel', clips: true },
        });
      }
    }
  } catch (error) {
    // Restore what later tests expect without replacing the real failure.
    await restoreLight().catch(() => undefined);
    throw error;
  }
  await restoreLight();
});
