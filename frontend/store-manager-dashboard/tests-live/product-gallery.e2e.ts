import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('saved photo deletion visually distinguishes the destructive action', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/products?tab=catalog');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Copper Tray');
  const row = main.getByRole('row').filter({ hasText: 'Copper Tray' });
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const gallery = screen.getByRole('region', 'إدارة صور المنتج');
  const first = gallery.getByRole('article', 'صورة المنتج رقم 1');
  const second = gallery.getByRole('article', 'صورة المنتج رقم 2');
  await expect(first.getByRole('img', 'صورة 1')).toBeVisible();
  await expect(second.getByRole('img', 'صورة 2')).toBeVisible();
  await second.getByRole('button', 'حذف الصورة 2').tap();
  // Which card holds the confirm and which photo it names are facts for locators; the model judges only how it looks.
  const popup = second.getByRole('group', 'تأكيد حذف الصورة 2');
  await expect(popup).toBeVisible();
  await expect(popup).toContainText('حذف الصورة 2 من المعرض نهائياً؟');
  await expect(first.getByRole('group', /^تأكيد حذف الصورة/)).toHaveCount(0);
  await expect(popup.getByRole('button', 'إلغاء')).toBeFocused();
  // The model missed a delete button without its red and a confirm moved over the upload area: measure both.
  const look = await browser.evaluate(() => {
    const confirm = document.querySelector('[role="group"][aria-label="تأكيد حذف الصورة 2"]')!;
    const colour = (label: string) => {
      const { color, backgroundColor } = getComputedStyle([...confirm.querySelectorAll('button')].find((button) => button.textContent?.trim() === label)!);
      return `${color} on ${backgroundColor}`;
    };
    const [inner, card] = [confirm, confirm.closest('article')!].map((element) => element.getBoundingClientRect());
    return {
      remove: colour('حذف'),
      cancel: colour('إلغاء'),
      insideItsCard: inner.left >= card.left && inner.right <= card.right && inner.top >= card.top && inner.bottom <= card.bottom,
    };
  });
  expect(look).toEqual({ remove: 'rgb(253, 249, 244) on rgb(158, 35, 32)', cancel: 'rgb(70, 25, 31) on rgba(0, 0, 0, 0)', insideItsCard: true });
  await agent.assert(
    'In the upper part of the editor, a red question asks whether to delete photo 2. Under it are two buttons: حذف on red with a trash icon, and إلغاء in a neutral look. The question and both buttons are easy to read, and none of them lies over the text or the buttons of another box.',
    { vision: 'only', timeout: 120_000 },
  );
});
