import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openFromRail } from './support/navigation.ts';
import { notificationsAnswer } from '../../tests/support/notificationsAnswer.mjs';

// The owner's unsaved-changes dialog (dca004da): 448px wide with its question on one line.
// offset sizes ignore the dialog's entrance scale animation.
const discardLayout = () => {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"][data-variant="staff-confirm"]')!;
  const question = document.getElementById(dialog.getAttribute('aria-describedby')!)!;
  return { width: dialog.offsetWidth, lines: Math.round(question.offsetHeight / parseFloat(getComputedStyle(question).lineHeight)) };
};

test('an admin can keep a warehouse message when leaving, or discard it and go back', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await openFromRail(screen, 'طلبات العملاء');
  const queue = screen.getByRole('navigation', 'قائمة الطلبات');
  await queue.getByRole('button').filter({ hasText: 'DA-E2E-70-001' }).tap();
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
  await rail.getByRole('link', 'طلبات العملاء').tap();
  await expect(popup).toHaveCount(0);
  await expect(browser).toHaveURL(taskUrl);
  await expect(message).toHaveValue(draft);

  const home = rail.getByRole('link', 'الرئيسية');
  await keepDraft(() => home.tap());
  await expect(home).toBeFocused();
  await screen.getByRole('banner').hover();
  const tab = screen.getByRole('tab', /^كل الطلبات/);
  await keepDraft(() => tab.tap(), () => browser.keyboard.press('Escape'));
  await expect(tab).toBeFocused();
  await keepDraft(() => browser.evaluate(() => window.history.back()), () => popup.getByRole('button', 'إغلاق').tap());
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await keepDraft(() => screen.getByRole('button', 'تسجيل الخروج').tap());

  // An already-read notification isolates its link from the mark-read request.
  const notification = { id: 990001, title: 'مراجعة الطلبات', type: 'order', read: true,
    timestamp: new Date().toISOString(), link: '/admin/orders?tab=all-orders' };
  await browser.route('**/api/admin/notifications?*', (route) =>
    route.fulfill({ status: 200, json: notificationsAnswer(route.request.url, [notification]) }));
  await screen.getByRole('button', /^الإشعارات/).tap();
  await keepDraft(() => screen.getByRole('dialog', 'لوحة الإشعارات')
    .getByRole('button').filter({ hasText: notification.title }).tap());

  await browser.evaluate(() => window.history.back());
  await expectWarning();
  await discard.tap();
  await expect(popup).toHaveCount(0);
  // An opened order is a step of its own: Back closes it and stays on the orders.
  await expect(browser).toHaveURL(/\/orders$/);
  await expect(screen.getByRole('heading', 'طلبات العملاء', { level: 1 })).toBeVisible();
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(taskUrl);
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  await expect(message).toHaveValue('');
  await openFromRail(screen, 'الرئيسية');
  await expect(screen.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
});
