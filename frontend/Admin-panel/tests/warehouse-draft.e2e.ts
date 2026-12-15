import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openFromRail } from './support/navigation.ts';

test('an admin can keep a warehouse message when leaving, or discard it and go back', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await openFromRail(screen, 'طلبات الزبائن');
  const task = screen.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  const message = task.getByLabel('نص الرسالة');
  const draft = 'جاهز للنقل بعد الظهر';
  await message.fill(draft);
  const taskUrl = await browser.url();
  const warnings: string[] = [];
  let discard = false;
  const unsubscribe = await browser.onDialog(async (dialog) => {
    warnings.push(dialog.message);
    if (discard) await dialog.accept();
    else await dialog.dismiss();
  });

  async function keepDraft(attempt: () => Promise<unknown>) {
    const count = warnings.length;
    await attempt();
    await expect.poll(() => warnings.length, { message: 'expected a warning before leaving the warehouse draft' }).toBe(count + 1);
    expect(warnings[count]).toContain('تغييرات غير محفوظة');
    await expect(browser).toHaveURL(taskUrl);
    await expect(message).toHaveValue(draft);
  }

  await keepDraft(() => openFromRail(screen, 'الرئيسية'));
  await keepDraft(() => screen.getByRole('button', 'كل الطلبات').tap());
  await keepDraft(() => browser.evaluate(() => window.history.back()));
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await keepDraft(() => screen.getByRole('button', 'تسجيل الخروج').tap());
  await screen.getByRole('button', 'قائمة الحساب').tap();

  // An already-read notification isolates its link from the mark-read request.
  const notification = { id: 990001, title: 'مراجعة الطلبات', type: 'order', read: true,
    timestamp: new Date().toISOString(), link: '/admin/orders?tab=all-orders' };
  await browser.route('**/api/admin/notifications', (route) =>
    route.fulfill({ status: 200, json: { data: { notifications: [notification] } } }));
  await screen.getByRole('button', /^الإشعارات/).tap();
  await keepDraft(() => screen.getByRole('dialog', 'لوحة الإشعارات')
    .getByRole('button').filter({ hasText: notification.title }).tap());

  discard = true;
  await browser.evaluate(() => window.history.back());
  await expect(screen.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
  expect(warnings).toHaveLength(6);
  await unsubscribe();
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(taskUrl);
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  await expect(message).toHaveValue('');
  await openFromRail(screen, 'الرئيسية');
  await expect(screen.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
});
