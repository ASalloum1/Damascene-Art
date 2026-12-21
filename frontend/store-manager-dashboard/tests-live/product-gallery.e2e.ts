import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('saved photo deletion visually distinguishes the destructive action', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/products?tab=catalog');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث عن منتج أو رمز QR...').fill('Copper Tray');
  const row = main.getByRole('row').filter({ hasText: 'Copper Tray' });
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const gallery = screen.getByRole('region', 'إدارة صور المنتج');
  await gallery.getByRole('button', 'حذف الصورة 2').tap();
  const popup = screen.getByRole('dialog', 'تأكيد حذف الصورة 2');
  await expect(popup.getByRole('button', 'إلغاء')).toBeFocused();
  await agent.assert(
    'The numbered photo deletion warning stands out as a centered popup over the dimmed catalog. A trash icon in a tinted circle reinforces the warning and the destructive action is visually distinct from the neutral cancel button.',
    { vision: 'only', timeout: 120_000 },
  );
});
