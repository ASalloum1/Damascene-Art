import { choosePreference } from './support/account.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';
import { chooseStartCustomer, startCustomerCombobox } from './support/startCustomer.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, '../../store-manager-dashboard/tests/fixtures/product-request.png');

test('admin uses shared customer support inbox proactively, switches fulfillment tasks sub-section, and verifies AR/EN dark 390x844', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('navigation').getByRole('link', 'الرسائل').tap();
  await expect(screen.getByRole('tab', /المحادثات الداخلية/)).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('tab', /دعم العملاء/)).toBeVisible();
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });

  // Switch to Fulfillment tasks sub-section inside Internal conversations.
  await screen.getByRole('tab', 'رسائل مهام التجهيز').tap();
  await expect(screen.getByLabel('بحث في مهام التجهيز')).toBeVisible({ timeout: 10_000 });

  // Verify Spec #62 tab URL/replaceState persistence across reload (Support -> reload -> Internal -> reload -> Support).
  const historyBeforeTab = await browser.evaluate(() => window.history.length);
  await screen.getByRole('tab', /دعم العملاء/).tap();
  await expect(browser).toHaveURL(/\/messages\?.*tab=support/, { timeout: 5_000 });
  expect(await browser.evaluate(() => window.history.length)).toBe(historyBeforeTab);
  await browser.reload();
  await expect(screen.getByRole('tab', /دعم العملاء/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

  await screen.getByRole('tab', /المحادثات الداخلية/).tap();
  await expect(browser).toHaveURL(/\/messages\?.*tab=internal/, { timeout: 5_000 });
  expect(await browser.evaluate(() => window.history.length)).toBe(historyBeforeTab);
  await browser.reload();
  await expect(screen.getByRole('tab', /المحادثات الداخلية/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

  // Switch to Customer support tab and start a proactive thread with a registered customer
  // in the «محادثة دعم جديدة» dialog (#230, approved layout B).
  await screen.getByRole('tab', /دعم العملاء/).tap();
  await expect(browser).toHaveURL(/\/messages\?.*tab=support/, { timeout: 5_000 });
  await screen.getByRole('button', 'محادثة دعم جديدة').tap();
  const startDialog = screen.getByRole('dialog', 'محادثة دعم جديدة');
  await expect(startDialog).toBeVisible({ timeout: 10_000 });
  const customerField = startCustomerCombobox(startDialog);
  await expect(customerField).toBeVisible({ timeout: 10_000 });

  // The field filters the customer list by name or email as you type (#166), and Escape closes
  // the results without closing the dialog. A query nobody matches shows the empty state.
  const customerEmail = credentials.user('customer').username;
  await customerField.fill('customer');
  await expect(startDialog.getByRole('option').first()).toBeVisible({ timeout: 10_000 });
  const allCustomers = await startDialog.getByRole('option').count();
  expect(allCustomers).toBeGreaterThan(1);
  await customerField.fill(customerEmail);
  await expect(startDialog.getByRole('option')).toHaveCount(1);
  await customerField.fill('no-such-customer-zzz');
  await expect(startDialog.getByRole('option')).toHaveCount(0);
  await expect(startDialog.getByText('لا يوجد عملاء مطابقون.')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(startDialog.getByRole('listbox')).toHaveCount(0);
  await expect(startDialog).toBeVisible();
  await chooseStartCustomer(startDialog, browser, customerEmail);
  await startDialog.getByLabel('موضوع الدعم').fill('Proactive Order Check 2026');
  // The window's fields share one look, its photo opens from the drop zone alone, and its buttons stand at one end.
  expect.soft(await browser.evaluate(() => {
    const dialog = document.querySelector('dialog[open], [role="dialog"]')!;
    // Without the border's colour: the subject has the focus here.
    const look = (element: Element) => { const { borderTopWidth, borderTopStyle, borderTopLeftRadius, backgroundColor } = getComputedStyle(element); return [borderTopWidth, borderTopStyle, borderTopLeftRadius, backgroundColor].join(' '); };
    const message = dialog.querySelector('textarea')!;
    const subject = [...dialog.querySelectorAll('input:not([type="file"])')].at(-1)!;
    const [cancel, start] = dialog.querySelectorAll('[data-staff-dialog-footer] button');
    return {
      sameLook: look(message) === look(subject),
      fullWidth: message.getBoundingClientRect().width === subject.getBoundingClientRect().width,
      fileInput: getComputedStyle(dialog.querySelector('input[type="file"]')!).display,
      gap: Math.round(cancel.getBoundingClientRect().left - start.getBoundingClientRect().right),
    };
  })).toEqual({ sameLook: true, fullWidth: true, fileInput: 'none', gap: 8 });
  await startDialog.getByLabel('الرسالة الأولى للدعم').fill('Hello from Stores Director support.');

  // A failed start explains itself in Arabic as the app's toast (an operation error, 17.3 and Q52),
  // never in the server's text (#243); the dialog stays open and keeps what was typed.
  const startRoute = /\/api\/staff\/support-conversations$/;
  await browser.route(startRoute, async (route) => {
    if (route.request.method === 'POST') {
      await route.fulfill({ status: 503, json: { message: 'Support is unavailable right now.' } });
      return;
    }
    await route.continue();
  });
  await startDialog.getByRole('button', 'بدء المحادثة').tap();
  const toast = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'تعذّر بدء محادثة الدعم.' });
  await expect.soft(toast).toBeVisible({ timeout: 10_000 });
  // The toast shows inside the open dialog, above it (toastTopLayer.mjs); no inline alert besides it.
  await expect.soft(startDialog.getByRole('alert').filter({ hasNot: screen.getByRole('button', 'إغلاق الإشعار') })).toHaveCount(0);
  await expect(screen.getByText('Support is unavailable right now.')).toHaveCount(0);
  await expect(startDialog).toBeVisible();
  await expect(startDialog.getByLabel('موضوع الدعم')).toHaveValue('Proactive Order Check 2026');
  await browser.unroute(startRoute);

  const createPromise = browser.waitForResponse(/\/api\/staff\/support-conversations$/);
  await startDialog.getByRole('button', 'بدء المحادثة').tap();
  expect((await createPromise).status).toBe(201);
  await expect(startDialog).toBeHidden();

  await expect(screen.getByText('Hello from Stores Director support.').first()).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText(/مستلمة بواسطة/).first()).toBeVisible();

  // Send a support attachment and verify keyboard-accessible lightbox open, Escape close, and focus return.
  const imgReplyPromise = browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/messages$/);
  await screen.getByLabel('ملف صورة الدعم').setInputFiles(fixtureImagePath);
  await screen.getByLabel('نص رد الدعم').fill('Support attachment keyboard check');
  await screen.getByRole('button', 'إرسال').tap();
  expect((await imgReplyPromise).status).toBe(201);
  const supportImgBtn = screen.getByRole('button', /فتح معاينة الصورة/).first();
  await expect(supportImgBtn).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(() => {
    const btn = document.querySelector<HTMLButtonElement>('.im-msg-image-btn');
    btn?.focus();
    btn?.click();
  });
  const supportLightbox = screen.getByRole('dialog', 'معاينة الصورة');
  await expect(supportLightbox).toBeVisible({ timeout: 5_000 });
  const supportCloseFocused = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.getAttribute('aria-label') === 'إغلاق معاينة الصورة') return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(supportCloseFocused).toBe(true);
  await browser.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await expect(supportLightbox).toHaveCount(0);
  const supportFocusReturned = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.classList.contains('im-msg-image-btn')) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(supportFocusReturned).toBe(true);

  // Close and reopen thread.
  const closePromise = browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/status$/);
  await screen.getByRole('button', 'إغلاق').tap();
  expect((await closePromise).status).toBe(200);
  await expect(screen.getByRole('button', 'إعادة فتح')).toBeVisible({ timeout: 10_000 });

  // The closed conversation moves to «مغلقة», which stays collapsed until it is opened.
  const closedGroup = screen.getByRole('region', 'مغلقة');
  const closedToggle = closedGroup.getByRole('button', /^مغلقة/);
  const closedRow = closedGroup.getByRole('button', /Proactive Order Check 2026/);
  await expect(closedToggle).toHaveAttribute('aria-expanded', 'false', { timeout: 10_000 });
  await expect(closedRow).toHaveCount(0);
  await closedToggle.tap();
  await expect(closedToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(closedRow).toBeVisible();

  // Switch to English + Dark + Mobile 390x844 via approved header Account Menu.
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  await expect(screen.getByRole('tab', /Customer support/)).toBeVisible({ timeout: 5_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to support list')).toBeVisible({ timeout: 5_000 });

  // Closing cleared the claim on the server, so reopening offers «Claim conversation» again and no «Release».
  const reopenPromise = browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/status$/);
  await screen.getByRole('button', 'Reopen').tap();
  expect((await reopenPromise).status).toBe(200);
  await expect(screen.getByRole('button', 'Claim conversation')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('button', 'Release')).toHaveCount(0);

  // At 390 px the thread title and «Close» do not overlap, the name and the email take a line
  // each with no «·» left hanging, and the page does not scroll sideways.
  expect(await supportHeaderAtPhoneWidth(browser)).toEqual({ overlap: false, dotShown: false, sideScroll: false });

  // The start dialog fits the phone screen, and Escape cancels it.
  await screen.getByRole('button', 'Back to support list').tap();
  await screen.getByRole('button', 'New support thread').tap();
  const phoneDialog = screen.getByRole('dialog', 'New support thread');
  await expect(phoneDialog).toBeVisible({ timeout: 5_000 });
  const dialogBox = await browser.evaluate(() => {
    const box = document.querySelector('dialog[open]')?.getBoundingClientRect();
    return box ? { left: box.left, right: box.right, viewport: window.innerWidth } : null;
  });
  expect(dialogBox).not.toBeNull();
  expect(dialogBox!.left).toBeGreaterThanOrEqual(0);
  expect(dialogBox!.right).toBeLessThanOrEqual(dialogBox!.viewport);
  await browser.keyboard.press('Escape');
  await expect(phoneDialog).toBeHidden();
});

/** The open support thread's header at phone width: whether «Close» overlaps the title, the «·» shows, or the page scrolls sideways. */
async function supportHeaderAtPhoneWidth(browser) {
  return browser.evaluate(() => {
    const header = document.querySelector('.im-support-header');
    const title = header?.querySelector('h2')?.parentElement?.getBoundingClientRect();
    const close = [...(header?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.trim() === 'Close')?.getBoundingClientRect();
    const dot = header?.querySelector('p > [aria-hidden="true"]');
    if (!title || !close || !dot) return null;
    const overlap = Math.min(title.right, close.right) - Math.max(title.left, close.left) > 1
      && Math.min(title.bottom, close.bottom) - Math.max(title.top, close.top) > 1;
    return {
      overlap,
      dotShown: getComputedStyle(dot).display !== 'none',
      sideScroll: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
}

// The open staff thread also reloads on support inbox updates and on staff notifications, which
// hid a dead support.message.sent channel (#175). With both of those channels denied, the
// customer's message can only appear through the conversation's own broadcast.
test('a customer message reaches the open staff support thread through its own broadcast while the inbox and notification channels are denied', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const customer = credentials.user('customer');
  const customerApi = await signInCustomer(app.baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');

  const subject = 'Staff live message check';
  const openingBody = 'Customer opened this thread for the staff live check.';
  const createRes = await customerApi('/api/customers/support-conversations', {
    method: 'POST',
    body: JSON.stringify({ subject, body: openingBody }),
  });
  expect(createRes.status).toBe(201);
  const createJson = await createRes.json() as { data: { conversation: { id: number } } };
  const conversationId = Number(createJson.data.conversation.id);

  const deniedChannels: string[] = [];
  await browser.route('**/api/staff/broadcasting/auth', async (route) => {
    const channelName = String((JSON.parse(route.request.postData || '{}') as { channel_name?: string }).channel_name ?? '');
    if (channelName.startsWith('private-support-inbox.') || channelName.startsWith('private-App.Models.User.')) {
      deniedChannels.push(channelName);
      await route.fulfill({ status: 403, json: { message: 'Channel denied by the live message test.' } });
      return;
    }
    await route.fallback();
  });

  await app.open('/messages?tab=support');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', new RegExp(subject)).tap();
  await expect(screen.getByText(openingBody).first()).toBeVisible({ timeout: 10_000 });

  // Send the message only once this conversation's private channel is subscribed.
  await expect.poll(() => browser.evaluate((prefix: string) => {
    type PusherChannel = { name: string; subscribed: boolean };
    const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
    return (pusher?.instances ?? []).some((client) => client.allChannels()
      .some((channel) => channel.name.startsWith(prefix) && channel.subscribed));
  }, `private-support-conversations.${conversationId}.`), {
    timeout: 10_000,
    message: 'the open staff thread never subscribed to its private channel',
  }).toBe(true);
  expect(deniedChannels.some((name) => name.startsWith('private-support-inbox.'))).toBe(true);
  expect(deniedChannels.some((name) => name.startsWith('private-App.Models.User.'))).toBe(true);

  const messageText = 'Customer follow-up delivered on the conversation channel.';
  const sendRes = await customerApi(`/api/customers/support-conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body: messageText }),
  });
  expect(sendRes.status).toBe(201);

  await expect(screen.getByText(messageText).first()).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(/\/messages\?.*tab=support/);
});
