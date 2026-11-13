import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('invoice total can be edited and restored from the summary', async ({ app, screen }) => {
  await app.open('/store/?prototype=pos');
  await screen.getByRole('button', 'مراجعة الفاتورة', { exact: true }).tap();
  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByLabel('الإجمالي المتفق عليه')).toBeVisible();
  await dialog.getByLabel('الإجمالي المتفق عليه').fill('600000');
  await expect(dialog.getByText('٦٠٠,٠٠٠ $', { exact: true })).toBeVisible();
  await dialog.getByRole('button', 'إعادة لمجموع القطع').tap();
  await expect(dialog.getByText('٦٦٥,٠٠٠ $', { exact: true })).toBeVisible();
});

test('coupon checkout skips negotiation and applies the discount once', async ({ app, screen }) => {
  await app.open('/store/?prototype=pos&variant=B');
  const main = screen.getByRole('main', 'محتوى الصفحة');
  await expect(main.getByRole('heading', 'الفاتورة الحالية')).toBeVisible();
  await expect(main.getByRole('navigation', 'تبديل شكل النموذج')).toHaveCount(0);
  await main.getByPlaceholder('جرّب REL20').fill('REL20');
  await main.getByRole('button', 'تطبيق الكوبون').tap();
  await expect(main.getByRole('status')).toContainText('REL20');
  await expect(main.getByRole('radio')).toHaveCount(0);
  await expect(main.getByText('حسم ٢٠٪', { exact: true })).toHaveCount(0);
  await main.getByRole('button', 'طباعة الفاتورة', { exact: true }).tap();
  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByText('٥٥٢,٠٠٠ $', { exact: true })).toBeVisible();
  await expect(dialog.getByText('كوبون REL20 على الإجمالي')).toBeVisible();
  await expect(dialog.getByText('راجع أسعار الفاتورة')).toHaveCount(0);
});
