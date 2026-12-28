import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openFromRail } from './support/staffShell.ts';

// The owner's unsaved-changes dialog (dca004da): 448px wide with its question on one line.
// offset sizes ignore the dialog's entrance scale animation.
const discardLayout = () => {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"][data-variant="staff-confirm"]')!;
  const question = document.getElementById(dialog.getAttribute('aria-describedby')!)!;
  return { width: dialog.offsetWidth, lines: Math.round(question.offsetHeight / parseFloat(getComputedStyle(question).lineHeight)) };
};

test('a branch manager can keep an unsent task message or discard it on departure', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await openFromRail(screen, 'طلبات التجهيز');
  const queue = screen.getByRole('navigation', 'قائمة الطلبات');
  const queueItem = queue.getByRole('button').filter({ hasText: 'DA-E2E-70-001' });
  await queueItem.tap();
  await expect(browser).toHaveURL(/[?&]open=\d+/);
  const task = screen.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  const message = task.getByLabel('نص الرسالة');
  const draft = 'جاهز للنقل بعد الظهر';
  await message.fill(draft);
  const taskUrl = await browser.url();
  const popup = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  const keep = popup.getByRole('button', 'متابعة التعديل');
  const discard = popup.getByRole('button', 'تجاهل التغييرات');

  async function expectWarning() {
    await expect(popup).toBeVisible();
    await expect(popup.getByRole('heading', 'تغييرات غير محفوظة', { level: 2 })).toBeVisible();
    await expect(popup.getByText('لديك تغييرات غير محفوظة. هل تريد تجاهلها؟')).toBeVisible();
    await expect(screen.getByRole('dialog', { visible: true })).toHaveCount(1);
    await expect(keep).toBeFocused();
    await expect(discard).toBeVisible();
    expect(await browser.evaluate(discardLayout)).toEqual({ width: 448, lines: 1 });
    await expect(browser).toHaveURL(taskUrl);
  }

  async function keepDraft(attempt: () => Promise<unknown>, dismiss = () => keep.tap()) {
    await attempt();
    await expectWarning();
    await dismiss();
    await expect(popup).toHaveCount(0);
    await expect(browser).toHaveURL(taskUrl);
    await expect(message).toHaveValue(draft);
  }

  const rail = screen.getByRole('navigation', 'القائمة الرئيسية');
  await rail.getByRole('link', 'طلبات التجهيز').tap();
  await expect(popup).toHaveCount(0);
  await expect(browser).toHaveURL(taskUrl);
  await expect(message).toHaveValue(draft);

  const home = rail.getByRole('link', 'الرئيسية');
  await keepDraft(() => home.tap());
  await expect(home).toBeFocused();
  await screen.getByRole('button', 'قائمة الحساب').hover();
  await keepDraft(() => queueItem.tap(), () => browser.keyboard.press('Escape'));
  await expect(queueItem).toBeFocused();
  await keepDraft(() => browser.evaluate(() => window.history.back()), () => popup.getByRole('button', 'إغلاق').tap());
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await keepDraft(() => screen.getByRole('button', 'تسجيل الخروج').tap());
  await browser.evaluate(() => window.history.back());
  await expectWarning();
  await discard.tap();
  await expect(popup).toHaveCount(0);
  // An opened task is a step of its own (#404): Back closes it, and the next Back leaves the page without a question.
  await expect(browser).toHaveURL(/\/store\/fulfillment-tasks$/);
  await expect(message).toHaveCount(0);
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/$/);
  await expect(popup).toHaveCount(0);
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/fulfillment-tasks$/);
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(taskUrl);
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  await expect(message).toHaveValue('');
  await openFromRail(screen, 'الرئيسية');
  await expect(browser).toHaveURL(/\/store\/$/);
});

test('the English unsaved-changes question stays on one line in the 448px dialog', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await browser.reload();
  await openFromRail(screen, 'Fulfillment Tasks');
  await screen.getByRole('navigation', 'Order queue').getByRole('button').filter({ hasText: 'DA-E2E-70-001' }).tap();
  await expect(browser).toHaveURL(/[?&]open=\d+/);
  const task = screen.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await task.getByRole('button', /^Messages/).tap();
  await task.getByLabel('Message').fill('Ready for transfer after noon');
  await screen.getByRole('navigation', 'Main navigation').getByRole('link', 'Home').tap();
  const popup = screen.getByRole('dialog', 'Unsaved changes');
  await expect(popup.getByText('Discard your unsaved changes?')).toBeVisible();
  expect(await browser.evaluate(discardLayout)).toEqual({ width: 448, lines: 1 });
  await popup.getByRole('button', 'Discard changes').tap();
  await expect(popup).toHaveCount(0);
  await expect(browser).toHaveURL(/\/store\/$/);
});
