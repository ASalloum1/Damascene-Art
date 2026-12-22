import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';
import { popupLine } from '../../tests/support/staffPopupLine.mjs';

test('staff popups outside the daily log draw one gold line along their rounded top', { session: 'admin' }, async ({ app, browser, screen }) => {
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
      await task.getByRole('button', /BS-0002/).tap();
      await task.getByRole('button', 'فتح السجل الكامل').tap();
      return screen.getByRole('dialog', 'BS-0002');
    }],
    // Its title bar sits inside the dialog's form, not directly under the popup.
    ['special request', async () => {
      await app.open('/special-requests');
      await main.getByRole('button', 'أرسل السعر للزبون').first().tap();
      return screen.getByRole('dialog').filter({ hasText: 'أرسل السعر للزبون' });
    }],
    // The orders desk window (desk.css).
    ['orders desk', async () => {
      await app.open('/orders?tab=all-orders');
      await main.getByRole('button').filter({ hasText: 'Omar Khaled' }).filter({ hasText: 'Damascus Lantern' }).tap();
      return screen.getByRole('dialog', /^الطلب ORD-/);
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
        const line = await browser.evaluate(popupLine);
        expect.soft(line.top, `${name} ${theme}`).toBe(line.expected);
        expect.soft(line.frame, `${name} ${theme}`).toEqual(['0px', '0px', '0px']);
        expect.soft(line.headerTrim, `${name} ${theme}`).toBe('none');
        expect.soft(line.corners, `${name} ${theme}`).toEqual({ rounded: true, clips: true });
        expect.soft(line.barGap, `${name} ${theme}: navy bar under the line`).toBe(0);
      }
    }
  } catch (error) {
    // Restore what later tests expect without replacing the real failure.
    await restoreLight().catch(() => undefined);
    throw error;
  }
  await restoreLight();
});
