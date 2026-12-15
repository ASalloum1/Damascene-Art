// Scratch capture for #166 final QA (spec #157), Admin side. Run from frontend/Admin-panel:
//
//   cp ../../docs/qa/spec-157-design-conformance/166/capture-admin.e2e.ts tests/zz-166-capture.e2e.ts
//   E2E_DATABASE_PATH=/tmp/<fresh>.sqlite ~/.local/share/damascene-art/e2e-slot.sh timeout 45m \
//     npx e2e run tests/zz-166-capture.e2e.ts --retries 0 --exclude-tag live-model
//   rm tests/zz-166-capture.e2e.ts
//
// The screenshots land in .e2e/results/<test>/attempt-1/screenshots/. Data is seeded through the real
// APIs and the app's own dialogs: a customer opens a support thread, the admin replies, and the admin
// starts a private conversation with a branch manager. No mock data, no route stand-ins.
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';

async function settle(browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await browser.evaluate((prefs: { language: string; theme: string }) => {
    localStorage.setItem('damascene.auth.staff.language.v1', prefs.language);
    localStorage.setItem('damascene.auth.staff.theme.v1', prefs.theme);
  }, { language, theme });
}

test('capture the #166 staff messaging states', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const customer = credentials.user('customer');
  const customerApi = await signInCustomer(app.baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const subject = 'استفسار عن طلب الفانوس النحاسي';
  const created = await customerApi('/api/customers/support-conversations', {
    method: 'POST',
    body: JSON.stringify({ subject, body: 'مرحباً، هل يمكنني تغيير لون الفانوس قبل الشحن؟' }),
  });
  expect(created.status).toBe(201);
  const conversationId = Number(((await created.json()) as { data: { conversation: { id: number } } }).data.conversation.id);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?capture-166=1');
  await settle(browser, 'ar', 'light');

  // 1. Support tab, thread open: aligned bars and the shared composer.
  await app.open(`/messages?tab=support&conversationId=${conversationId}`);
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByText('مرحباً، هل يمكنني تغيير لون الفانوس قبل الشحن؟').first()).toBeVisible({ timeout: 10_000 });
  const claim = screen.getByRole('button', /استلام/).first();
  if (await claim.count()) await claim.tap();
  for (const text of ['أهلاً بك، نعم يمكن ذلك قبل التغليف.', 'سأؤكد لك اللون المتوفر خلال ساعة.']) {
    await screen.getByLabel('نص رد الدعم').fill(text);
    await screen.getByRole('button', 'إرسال').tap();
    await expect(screen.getByText(text).first()).toBeVisible({ timeout: 10_000 });
  }
  await screen.getByLabel('نص رد الدعم').fill('هل يناسبك اللون الأخضر الداكن؟');
  await app.screenshot('support-thread-ar-light-1440');

  // 2. Internal tab with the new bar and a real private conversation.
  await screen.getByRole('tab', /المحادثات الداخلية/).tap();
  await expect(screen.getByRole('button', 'محادثة جديدة')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', 'محادثة جديدة').tap();
  const picker = screen.getByRole('dialog', 'اختر مديراً نشطاً');
  await expect(picker).toBeVisible({ timeout: 10_000 });
  await expect(picker.getByRole('button', /مدير/).first()).toBeVisible({ timeout: 10_000 });
  // 3. The manager picker dialog.
  await app.screenshot('manager-picker-ar-light-1440');
  await picker.getByRole('button', /مدير فرع/).first().tap();
  await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });
  for (const text of ['صباح الخير، هل وصلت شحنة الفوانيس؟', 'وصلت أمس وسأرسل لك الكميات.']) {
    await screen.getByLabel('نص الرسالة').fill(text);
    await screen.getByRole('button', 'إرسال').tap();
    await expect(screen.getByText(text).first()).toBeVisible({ timeout: 10_000 });
  }
  await app.screenshot('internal-thread-ar-light-1440');

  // 4. The support start dialog with the customer combobox, English.
  await settle(browser, 'en', 'light');
  await app.open('/messages?tab=support');
  await expect(screen.getByText('Connected live').or(screen.getByText(/live/i)).first()).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', 'New support thread').tap();
  const startDialog = screen.getByRole('dialog', 'New support thread');
  await expect(startDialog).toBeVisible({ timeout: 10_000 });
  await startDialog.getByRole('combobox', 'Select customer').fill('customer');
  await expect(startDialog.getByRole('option').first()).toBeVisible({ timeout: 10_000 });
  await app.screenshot('start-dialog-combobox-en-light-1440');

  // 5. Phone width: the open support thread, Arabic light.
  await browser.keyboard.press('Escape');
  await settle(browser, 'ar', 'light');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open(`/messages?tab=support&conversationId=${conversationId}`);
  await expect(screen.getByLabel('نص رد الدعم')).toBeVisible({ timeout: 15_000 });
  await app.screenshot('support-thread-ar-light-390');
});
