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
  await agent.assert(
    'Inside the editor, a deletion warning covers the lower part of a single photo card. The other photo card and the upload area stay visible and in place beside it. The warning\'s destructive delete button has a trash icon and stands out clearly from the neutral cancel button.',
    { vision: 'only', timeout: 120_000 },
  );
});
