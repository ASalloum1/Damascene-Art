import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openFromRail } from './support/staffShell.ts';

test('a branch manager can keep an unsent task message or discard it on departure', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await openFromRail(screen, 'طلبات التجهيز');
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
    await expect.poll(() => warnings.length, { message: 'expected a warning before leaving the branch draft' }).toBe(count + 1);
    expect(warnings[count]).toBe('لديك تغييرات غير محفوظة. هل تريد تجاهلها؟');
    await expect(browser).toHaveURL(taskUrl);
    await expect(message).toHaveValue(draft);
  }

  await keepDraft(() => openFromRail(screen, 'الرئيسية'));
  await keepDraft(() => browser.evaluate(() => window.history.back()));
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await keepDraft(() => screen.getByRole('button', 'تسجيل الخروج').tap());
  discard = true;
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/$/);
  expect(warnings).toHaveLength(4);
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(taskUrl);
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  await expect(message).toHaveValue('');
  await openFromRail(screen, 'الرئيسية');
  await expect(browser).toHaveURL(/\/store\/$/);
  expect(warnings).toHaveLength(4);
  await unsubscribe();
});
