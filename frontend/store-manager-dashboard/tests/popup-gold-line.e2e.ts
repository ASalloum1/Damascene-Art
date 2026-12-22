import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/staffShell.ts';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';
import { popupLine } from '../../tests/support/staffPopupLine.mjs';

test('staff popups draw one gold line along their rounded top', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const popups = [
    // Shared staff popup rule (staffDialogHeader.css).
    ['internal message picker', async () => {
      await app.open('/store/messages');
      await main.getByRole('button', 'محادثة جديدة').tap();
      return screen.getByRole('dialog', 'اختر مديراً نشطاً');
    }],
    ['marketing catalog picker', async () => {
      await app.open('/store/marketing-scene');
      await main.getByTestId('open-catalog-btn').tap();
      return screen.getByRole('dialog', 'اختيار صورة من الكتالوج');
    }],
    // The orders desk window (desk.css).
    ['orders desk', async () => {
      await app.open('/store/orders?tab=orders');
      await main.getByRole('button', 'تكبير صورة Fulfillment Test Bowl').tap();
      return screen.getByRole('dialog', 'Fulfillment Test Bowl');
    }],
    // A desk form window, opened over the order and left unsent.
    ['orders desk form', async () => {
      await app.open('/store/orders?tab=orders');
      await main.getByRole('table').getByRole('row').filter({ hasText: 'DA-E2E-70-001' }).getByText('Fulfillment Test Bowl').tap();
      await main.getByRole('article', 'تفاصيل الطلب DA-E2E-70-001').getByRole('button', 'إلغاء الطلب قبل الشحن').tap();
      return screen.getByRole('dialog', 'إلغاء الطلب قبل الشحن DA-E2E-70-001');
    }],
  ] as const;
  // A reload closes any open popup, so the header menu can switch the theme back.
  const restoreLight = async () => {
    await app.open('/store/');
    await choosePreference(screen, 'المظهر', 'فاتح');
  };
  try {
    for (const theme of ['فاتح', 'داكن']) {
      await app.open('/store/');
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
