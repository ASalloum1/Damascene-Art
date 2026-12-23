import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';
import { toast } from './support/toast.ts';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, '../../store-manager-dashboard/tests/fixtures/product-request.png');

// Header B owns both preferences. Load the saved values directly for the contrast checks.
async function usePreferences(browser, preferences: { language?: 'ar' | 'en'; theme?: 'system' | 'light' | 'dark' }) {
  await browser.evaluate((saved) => {
    for (const [name, value] of Object.entries(saved)) localStorage.setItem(`damascene.auth.customer.${name}.v1`, value as string);
  }, preferences);
  await browser.reload();
}

async function expectNoPreferenceControls(screen) {
  const main = screen.getByRole('main');
  for (const name of ['اللغة', 'المظهر', 'Language', 'Appearance']) await expect(main.getByLabel(name, { exact: true })).toHaveCount(0);
}

/** Resolves once the page has subscribed to a private channel that starts with `prefix`. */
async function expectSubscribed(browser, prefix: string) {
  await expect.poll(() => browser.evaluate((wanted: string) => {
    type PusherChannel = { name: string; subscribed: boolean };
    const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
    return (pusher?.instances ?? []).some((client) => client.allChannels()
      .some((channel) => channel.name.startsWith(wanted) && channel.subscribed));
  }, prefix), { timeout: 10_000, message: `never subscribed to ${prefix}` }).toBe(true);
}

test('registered customer submits Contact Us with private image, receives live Support Team reply, auto-reopens closed thread, and passes AR/EN dark 390x844 checks', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const admin = credentials.user('admin');
  const adminSeedPassword = process.env.E2E_USER_ADMIN_PASSWORD || 'password123';

  // 0. Guest Contact Us dark-mode primary Sign in button contrast (normal + hover across explicit dark, system dark, explicit light under dark OS) + closed drawer hidden in EN.
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await expect(screen.getByRole('button', /تسجيل الدخول/)).toBeVisible({ timeout: 15_000 });
  await expectNoPreferenceControls(screen);
  await usePreferences(browser, { language: 'en' });
  await expect(screen.getByRole('button', 'Sign in')).toBeVisible({ timeout: 15_000 });

  const measurePrimaryBtnContrast = async (btnLabel: string) => {
    const btn = screen.getByRole('button', btnLabel);
    await expect(btn).toBeVisible({ timeout: 5_000 });
    const rest = await browser.evaluate((label) => {
      const parseRgb = (s: string) => {
        const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
      };
      const lum = ([r, g, b]: number[]) => {
        const a = [r, g, b].map((v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
      };
      const contrast = (fg: string, bg: string) => {
        const l1 = lum(parseRgb(fg));
        const l2 = lum(parseRgb(bg));
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const el = Array.from(document.querySelectorAll<HTMLButtonElement>('.support-surface button')).find(
        (b) => b.textContent?.trim() === label,
      );
      if (!el) return { found: false, ratio: 0, fg: '', bg: '' };
      const cs = getComputedStyle(el);
      return { found: true, ratio: contrast(cs.color, cs.backgroundColor), fg: cs.color, bg: cs.backgroundColor };
    }, btnLabel);
    await btn.hover();
    await browser.evaluate(async () => {
      // Settle the hover transition; a running loader's infinite animation cannot finish.
      document.getAnimations()
        .filter((anim) => anim.effect?.getComputedTiming().endTime !== Infinity)
        .forEach((anim) => anim.finish());
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const hovered = await browser.evaluate((label) => {
      const parseRgb = (s: string) => {
        const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
      };
      const lum = ([r, g, b]: number[]) => {
        const a = [r, g, b].map((v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
      };
      const contrast = (fg: string, bg: string) => {
        const l1 = lum(parseRgb(fg));
        const l2 = lum(parseRgb(bg));
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const el = Array.from(document.querySelectorAll<HTMLButtonElement>('.support-surface button')).find(
        (b) => b.textContent?.trim() === label,
      );
      if (!el) return { found: false, ratio: 0, fg: '', bg: '' };
      const cs = getComputedStyle(el);
      return { found: true, ratio: contrast(cs.color, cs.backgroundColor), fg: cs.color, bg: cs.backgroundColor };
    }, btnLabel);
    return { rest, hovered };
  };

  // Explicit dark on guest Sign in button + verify closed mobile drawer is hidden in EN desktop.
  await usePreferences(browser, { theme: 'dark' });
  const guestDark = await measurePrimaryBtnContrast('Sign in');
  expect(guestDark.rest.found).toBe(true);
  expect(guestDark.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(guestDark.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await expect(screen.getByRole('dialog', 'Menu')).toHaveCount(0);

  // System dark & explicit light under dark OS media emulation on guest Sign in button.
  await browser.emulateMedia({ colorScheme: 'dark' });
  await usePreferences(browser, { theme: 'system' });
  const guestSystemDark = await measurePrimaryBtnContrast('Sign in');
  expect(guestSystemDark.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(guestSystemDark.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await usePreferences(browser, { theme: 'light' });
  const guestLightUnderDarkOs = await measurePrimaryBtnContrast('Sign in');
  expect(guestLightUnderDarkOs.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(guestLightUnderDarkOs.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  // Restore AR + light + light OS before proceeding with customer sign-in flow.
  await browser.emulateMedia({ colorScheme: 'light' });
  await usePreferences(browser, { language: 'ar' });

  // 1. Sign in as registered customer.
  await app.open('/login');
  await screen.getByLabel('البريد الإلكتروني').fill(customer.username);
  await screen.getByLabel('كلمة المرور').fill(customer.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/account', { timeout: 15_000 });

  const baseOrigin = await browser.evaluate(() => window.location.origin);

  // 2. Navigate to Contact Us page (no conversation yet: empty list beside the new-message form).
  await screen.getByRole('contentinfo').getByRole('link', 'تواصل معنا').tap();
  const main = screen.getByRole('main');
  await expect(main.getByText('لا محادثات بعد', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('heading', 'رسالة جديدة إلى فريق الدعم')).toBeVisible();
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await expectNoPreferenceControls(screen);

  // Check the list's primary button («New message») across explicit dark, system dark, explicit light under dark OS.
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  const emptyInboxDark = await measurePrimaryBtnContrast('New message');
  expect(emptyInboxDark.rest.found).toBe(true);
  expect(emptyInboxDark.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(emptyInboxDark.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await browser.emulateMedia({ colorScheme: 'dark' });
  await usePreferences(browser, { theme: 'system' });
  const emptyInboxSystemDark = await measurePrimaryBtnContrast('New message');
  expect(emptyInboxSystemDark.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(emptyInboxSystemDark.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await usePreferences(browser, { theme: 'light' });
  const emptyInboxLightUnderDarkOs = await measurePrimaryBtnContrast('New message');
  expect(emptyInboxLightUnderDarkOs.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(emptyInboxLightUnderDarkOs.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await browser.emulateMedia({ colorScheme: 'light' });
  await usePreferences(browser, { language: 'ar' });
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await expectSubscribed(browser, 'private-customer-support-inbox.');

  // 2b. Verify live proactive thread delivery when customer has NO conversation selected.
  const proactiveBrowser = await chromium.launch({ headless: true });
  try {
    const proactiveCtx = await proactiveBrowser.newContext();
    const proactivePage = await proactiveCtx.newPage();
    await proactivePage.goto(`${baseOrigin}/staff/login`);
    // Wait for the page's own session check to finish signed out; a check still in flight
    // after the sign-in below would see the session and leave the page mid-evaluate.
    await proactivePage.getByRole('heading', { name: /دخول المدراء|Staff sign in/ }).waitFor({ timeout: 15_000 });
    const proactiveSubject = 'Proactive Live Inbox 2026';
    const proactiveBody = 'Hello! Proactive update from Support Team.';
    const proactiveStatus = await proactivePage.evaluate(async ({ email, password, subject, body }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      const loginRes = await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ email, password }),
      });
      if (!loginRes.ok) return loginRes.status;

      const custRes = await fetch('/api/staff/support-conversations/customers', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const custJson = await custRes.json();
      const target = (custJson.data?.customers ?? []).find((c: { email: string }) => c.email === 'customer1@example.com') ?? custJson.data?.customers?.[0];
      if (!target?.id) return 404;

      const createRes = await fetch('/api/staff/support-conversations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ customer_user_id: target.id, subject, body }),
      });
      return createRes.status;
    }, { email: admin.username, password: adminSeedPassword, subject: proactiveSubject, body: proactiveBody });
    expect(proactiveStatus).toBe(201);
    await proactiveCtx.close();

    // Proactive conversation and unread badge appear LIVE in the customer inbox without reloading.
    await expect(screen.getByRole('button', new RegExp(proactiveSubject))).toBeVisible({ timeout: 15_000 });
    await expect(screen.getByRole('heading', /^محادثاتك/)).toContainText('1', { timeout: 10_000 });
  } finally {
    await proactiveBrowser.close();
  }

  // 3. The approved B «رسالة جديدة» form: topic chips over the customer's own records, then the fields.
  await screen.getByRole('button', 'رسالة جديدة', { exact: true }).tap();
  const form = main.getByRole('form', 'رسالة جديدة إلى فريق الدعم');
  const topics = form.getByRole('radiogroup', 'عمّ تريد أن تسألنا؟');
  const recordSelect = form.getByLabel('أيّ واحد؟');
  await expect(topics.getByRole('radio', 'استفسار أو شكوى عامة')).toBeChecked();
  await expect(recordSelect).toHaveCount(0);

  // An empty send names both required fields and asks the server for nothing.
  let contactPosts = 0;
  await browser.route(/\/api\/customers\/contact-us$/, async (route) => {
    contactPosts += 1;
    await route.fallback();
  });
  const send = form.getByRole('button', 'إرسال الرسالة');
  await send.tap();
  await expect(form.getByText('هذا الحقل مطلوب.')).toHaveCount(2);
  await expect(form.getByText('اكتب الموضوع والرسالة لإرسالها.')).toBeVisible();

  // Choosing «طلب» asks which one, and switching the topic clears the choice.
  const orderTopic = topics.getByText('طلب', { exact: true });
  const firstRecord = () => browser.evaluate(() => document.querySelector<HTMLSelectElement>('form select')?.options[1]?.value ?? '');
  await orderTopic.tap();
  await expect(recordSelect).toBeVisible({ timeout: 10_000 });
  await recordSelect.selectOption({ value: await firstRecord() });
  await topics.getByText('استفسار أو شكوى عامة', { exact: true }).tap();
  await expect(recordSelect).toHaveCount(0);
  await orderTopic.tap();
  await expect(recordSelect).toHaveValue('');

  const subjectText = 'Damaged walnut box 2026';
  const initialBody = 'Please inspect the inlaid lid photo attached.';
  await form.getByLabel('الموضوع').fill(subjectText);
  await form.getByLabel('الرسالة').fill(initialBody);
  await send.tap();
  await expect(form.getByText('اختر السجل الذي تسأل عنه، أو غيّر النوع إلى استفسار عام.')).toBeVisible();
  expect(contactPosts).toBe(0);

  const orderId = await firstRecord();
  await recordSelect.selectOption({ value: orderId });
  await form.getByLabel('ملف الصورة').setInputFiles(fixtureImagePath);
  await expect(form.getByRole('button', 'إزالة الصورة')).toBeVisible();
  const submitPromise = browser.waitForResponse(/\/api\/customers\/contact-us$/);
  await send.tap();
  const submitRes = await submitPromise;
  expect(submitRes.status).toBe(201);
  const submitJson = await submitRes.json();
  const conversationId = Number(submitJson.data.conversation.id);
  expect(conversationId).toBeGreaterThan(0);
  expect(submitJson.data.conversation.linked_record).toMatchObject({ type: 'order', id: Number(orderId) });
  await expect(main.getByText('أُرسلت رسالتك وفُتحت محادثة مع فريق الدعم.')).toBeVisible({ timeout: 10_000 });
  const thread = main.getByRole('region', new RegExp(subjectText));
  await expect(thread).toContainText('طلب ');

  // 4. Verify thread opens with decoded private attachment (no public /storage/ URL).
  await expect(screen.getByText(initialBody).first()).toBeVisible({ timeout: 10_000 });
  const hasDecodedPrivateImg = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 10_000) {
      const img = document.querySelector<HTMLImageElement>('img[src*="/api/customers/support-conversations/"]');
      if (img && img.complete && img.naturalWidth > 0 && !img.src.includes('/storage/')) return true;
      await new Promise((r) => setTimeout(r, 150));
    }
    return false;
  });
  expect(hasDecodedPrivateImg).toBe(true);

  // 5. Admin signs in via isolated browser context, claims & replies live, then closes the thread.
  const staffBrowser = await chromium.launch({ headless: true });
  try {
    const staffCtx = await staffBrowser.newContext();
    const staffPage = await staffCtx.newPage();
    await staffPage.goto(`${baseOrigin}/staff/login`);
    // Same wait as above: the sign-in below must not race the page's session check.
    await staffPage.getByRole('heading', { name: /دخول المدراء|Staff sign in/ }).waitFor({ timeout: 15_000 });

    // Helper to sign in and send staff requests on the same origin with staff CSRF cookie.
    const staffReplyText = 'Support Team confirmed replacement box at 15:30.';
    const staffResult = await staffPage.evaluate(async ({ email, password, convId, replyText }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      const loginRes = await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ email, password }),
      });
      if (!loginRes.ok) return { step: 'login', status: loginRes.status };

      const claimRes = await fetch(`/api/staff/support-conversations/${convId}/claim`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({}),
      });
      if (!claimRes.ok) return { step: 'claim', status: claimRes.status };

      const replyRes = await fetch(`/api/staff/support-conversations/${convId}/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ body: replyText }),
      });
      if (!replyRes.ok) return { step: 'reply', status: replyRes.status };

      return { step: 'ok', status: 201 };
    }, { email: admin.username, password: adminSeedPassword, convId: conversationId, replyText: staffReplyText });
    expect(staffResult.status).toBe(201);

    // 6. Customer receives Support Team reply LIVE without reloading, under unified Support Team identity!
    await expect(screen.getByText(staffReplyText).first()).toBeVisible({ timeout: 15_000 });
    expect(await browser.evaluate((text) => {
      const body = [...document.querySelectorAll('main p')].find((node) => node.textContent === text);
      return body?.parentElement?.previousElementSibling?.textContent ?? '';
    }, staffReplyText)).toContain('فريق الدعم');

    // Close the conversation as Admin.
    const closeStatus = await staffPage.evaluate(async (convId) => {
      const prefix = 'XSRF-STAFF=';
      const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
      const xsrf = hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      const res = await fetch(`/api/staff/support-conversations/${convId}/status`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': xsrf },
        body: JSON.stringify({ status: 'closed' }),
      });
      return res.status;
    }, conversationId);
    expect(closeStatus).toBe(200);
    await staffCtx.close();
  } finally {
    await staffBrowser.close();
  }

  // 7. Customer reloads -> thread persists as closed; customer sends a reply -> auto-reopens to open!
  await browser.reload();
  await expect(screen.getByRole('contentinfo').getByRole('link', 'تواصل معنا')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('contentinfo').getByRole('link', 'تواصل معنا').tap();
  await screen.getByRole('button', new RegExp(subjectText)).tap();
  await expect(thread.getByText('مغلقة', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(thread.getByText('هذه المحادثة مغلقة. يعيد ردّك فتحها، أو ابدأ رسالة جديدة.')).toBeVisible();

  const reopenText = 'Thanks, please also include gift wrapping.';
  const reopenPromise = browser.waitForResponse(new RegExp(`/api/customers/support-conversations/${conversationId}/messages$`));
  await thread.getByLabel('ردّك', { exact: true }).fill(reopenText);
  await thread.getByRole('button', 'إرسال', { exact: true }).tap();
  const reopenRes = await reopenPromise;
  expect(reopenRes.status).toBe(201);
  const reopenJson = await reopenRes.json();
  expect(reopenJson.data.reopened).toBe(true);
  await expect(thread.getByText('مفتوحة', { exact: true })).toBeVisible({ timeout: 10_000 });

  // 8. Verify EN + Dark mode + 390x844 mobile viewport + Western digits + dark-mode label contrast (B1) + baseline proportions (A2).
  await usePreferences(browser, { language: 'en', theme: 'dark' });
  await expect(screen.getByRole('heading', 'New message to the Support Team')).toBeVisible({ timeout: 15_000 });
  await expectNoPreferenceControls(screen);

  // Check New message form dark-mode label contrast and the desk's width.
  const darkFormMetrics = await browser.evaluate(() => {
    const parseRgb = (s: string) => {
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
    };
    const lum = ([r, g, b]: number[]) => {
      const a = [r, g, b].map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
    };
    const contrast = (fg: string, bg: string) => {
      const l1 = lum(parseRgb(fg));
      const l2 = lum(parseRgb(bg));
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const container = document.querySelector<HTMLElement>('.support-surface[data-auth-theme="dark"]');
    const form = container?.querySelector('form');
    const subjectLabel = Array.from(form?.querySelectorAll('label') ?? []).find((l) => l.textContent?.includes('Subject'));
    // The first painted background behind the label.
    let behind: HTMLElement | null = subjectLabel ?? null;
    while (behind && getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') behind = behind.parentElement;
    const inner = container?.querySelector('h1')?.closest('header')?.parentElement;
    return {
      deskMaxWidth: inner ? getComputedStyle(inner).maxWidth : '',
      subjectLabelContrast: subjectLabel && behind ? contrast(getComputedStyle(subjectLabel).color, getComputedStyle(behind).backgroundColor) : 0,
    };
  });
  expect(darkFormMetrics.deskMaxWidth).toBe('1200px');
  expect(darkFormMetrics.subjectLabelContrast).toBeGreaterThanOrEqual(4.5);

  // Check the Send message primary button (normal + hover) in explicit dark, system dark, and explicit light under dark OS.
  const sendDark = await measurePrimaryBtnContrast('Send message');
  expect(sendDark.rest.found).toBe(true);
  expect(sendDark.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(sendDark.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await browser.emulateMedia({ colorScheme: 'dark' });
  await usePreferences(browser, { theme: 'system' });
  const sendSystemDark = await measurePrimaryBtnContrast('Send message');
  expect(sendSystemDark.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(sendSystemDark.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await usePreferences(browser, { theme: 'light' });
  const sendLightUnderDarkOs = await measurePrimaryBtnContrast('Send message');
  expect(sendLightUnderDarkOs.rest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(sendLightUnderDarkOs.hovered.ratio).toBeGreaterThanOrEqual(4.5);

  await browser.emulateMedia({ colorScheme: 'light' });
  await usePreferences(browser, { theme: 'dark' });

  await screen.getByRole('button', new RegExp(subjectText)).tap();
  await expect(screen.getByText(/Support Team/).first()).toBeVisible();
  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to conversations')).toBeVisible({ timeout: 5_000 });
  const metrics = await browser.evaluate(() => {
    const el = document.querySelector('.support-surface[data-auth-theme="dark"]');
    const text = el?.textContent || '';
    return {
      darkActive: Boolean(el),
      hasEasternDigits: /[٠-٩]/.test(text),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(metrics.darkActive).toBe(true);
  expect(metrics.hasEasternDigits).toBe(false);
  expect(metrics.overflowX).toBeLessThanOrEqual(2);
});

test('customer mobile navigation drawer manages initial focus, Tab trap, Escape return, pointer navigation, and resize in AR and EN', async ({ app, browser }) => {
  await app.open('/contact');
  const origin = await browser.evaluate(() => window.location.origin);
  const peer = await chromium.launch({ headless: true });
  try {
    const page = await peer.newPage();
    for (const lang of ['ar', 'en'] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${origin}/contact`);
      await page.evaluate((language) => localStorage.setItem('damascene.auth.customer.language.v1', language), lang);
      await page.reload();
      await page.locator(`.support-surface[lang="${lang}"]`).waitFor({ state: 'visible', timeout: 15_000 });

      const english = lang === 'en';
      const openBtn = page.getByRole('button', { name: english ? 'Open menu' : 'فتح القائمة', exact: true });
      const drawer = page.getByRole('dialog', { name: english ? 'Menu' : 'القائمة', exact: true });
      const closeBtn = drawer.getByRole('button', { name: english ? 'Close menu' : 'إغلاق القائمة', exact: true });

      // Closed drawer must stay hidden at rest.
      expect(await drawer.count()).toBe(0);

      // 1. Open drawer -> initial focus moves immediately into close button (visible, not hidden).
      await openBtn.click();
      await drawer.waitFor({ state: 'visible', timeout: 5_000 });
      await expect.poll(() => closeBtn.evaluate((el) => el === document.activeElement), { timeout: 3_000 }).toBe(true);
      expect(await drawer.evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');

      // 2. Tab trap: Shift+Tab from first focusable wraps to last inside drawer; Tab from last wraps back to close button.
      await page.keyboard.press('Shift+Tab');
      const wrappedToLastInside = await drawer.getByRole('radio').last().evaluate((el) => el === document.activeElement);
      expect(wrappedToLastInside).toBe(true);
      await page.keyboard.press('Tab');
      const wrappedBackToFirst = await closeBtn.evaluate((el) => el === document.activeElement);
      expect(wrappedBackToFirst).toBe(true);

      // 3. Escape dismisses drawer and returns focus to hamburger trigger.
      await page.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden', timeout: 5_000 });
      expect(await openBtn.evaluate((el) => el === document.activeElement)).toBe(true);

      // 4. Pointer navigation from drawer closes drawer and navigates to /shop.
      await openBtn.click();
      await drawer.waitFor({ state: 'visible', timeout: 5_000 });
      await drawer.getByRole('link', { name: english ? 'Shop' : 'المتجر', exact: true }).click();
      await drawer.waitFor({ state: 'hidden', timeout: 5_000 });
      expect(new URL(page.url()).pathname).toBe('/shop');

      // 5. Open at mobile 390x844, resize to desktop 1440x900 while open, close via close button -> stays hidden.
      await openBtn.click();
      await drawer.waitFor({ state: 'visible', timeout: 5_000 });
      await page.setViewportSize({ width: 1440, height: 900 });
      await closeBtn.click();
      await drawer.waitFor({ state: 'hidden', timeout: 5_000 });
      expect(await drawer.count()).toBe(0);
    }
  } finally {
    await peer.close();
  }
});

// The page also reloads the open thread when the reply's customer inbox update arrives, which
// hid a dead support.message.sent channel (#175). With every list and thread refetch failing,
// the reply can only appear through the conversation's own broadcast.
test('a Support Team reply reaches the open conversation through its own broadcast while every refetch is blocked', { session: 'customer' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');
  const customer = credentials.user('customer');
  const admin = credentials.user('admin');
  const staff = createStaffJar(app.baseUrl);
  await staff.login(admin.username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const staffPost = (apiPath: string, body: unknown) => staff.request(apiPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const customersRes = await staff.request('/api/staff/support-conversations/customers');
  expect(customersRes.status).toBe(200);
  const customersJson = await customersRes.json() as { data?: { customers?: Array<{ id: number; email: string }> } };
  const target = customersJson.data?.customers?.find((c) => c.email === customer.username);
  if (!target) throw new Error(`Seeded customer ${customer.username} is not in the staff support customer list.`);

  const subject = 'Live reply channel check';
  const openingBody = 'Support Team opened this thread for the live reply check.';
  const createRes = await staffPost('/api/staff/support-conversations', { customer_user_id: target.id, subject, body: openingBody });
  expect(createRes.status).toBe(201);
  const createJson = await createRes.json() as { data: { conversation: { id: number } } };
  const conversationId = Number(createJson.data.conversation.id);

  let blockRefetch = false;
  const blockedRefetches: string[] = [];
  await browser.route(/\/api\/customers\/support-conversations(?:\/\d+)?(?:\?.*)?$/, async (route) => {
    if (blockRefetch && route.request.method === 'GET') {
      blockedRefetches.push(route.request.url);
      await route.fulfill({ status: 503, json: { message: 'Refetch blocked by the live reply test.' } });
      return;
    }
    await route.fallback();
  });

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', new RegExp(subject)).tap();
  await expect(screen.getByText(openingBody).first()).toBeVisible({ timeout: 10_000 });

  // Send the reply only once this conversation's private channel is subscribed.
  await expect.poll(() => browser.evaluate((prefix: string) => {
    type PusherChannel = { name: string; subscribed: boolean };
    const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
    return (pusher?.instances ?? []).some((client) => client.allChannels()
      .some((channel) => channel.name.startsWith(prefix) && channel.subscribed));
  }, `private-support-conversations.${conversationId}.`), {
    timeout: 10_000,
    message: 'the open conversation never subscribed to its private channel',
  }).toBe(true);

  blockRefetch = true;
  const replyText = 'Live reply delivered on the conversation channel.';
  const replyRes = await staffPost(`/api/staff/support-conversations/${conversationId}/messages`, { body: replyText });
  expect(replyRes.status).toBe(201);

  await expect(screen.getByText(replyText).first()).toBeVisible({ timeout: 10_000 });
  // The reply's customer inbox update did try to reload the thread, and that refetch failed.
  await expect.poll(() => blockedRefetches.length, {
    timeout: 10_000,
    message: 'the inbox update never tried to refetch, so the block proved nothing',
  }).toBeGreaterThan(0);
  await expect(browser).toHaveURL('/contact');
});

// #230: a staff member may start a support conversation with a photo and no text. The customer's
// list names it «صورة مرفقة», and the thread shows the photo with no empty text above it.
test('a support conversation started with a photo alone shows the photo to the customer', { session: 'customer' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');
  const customer = credentials.user('customer');
  const admin = credentials.user('admin');
  const staff = createStaffJar(app.baseUrl);
  await staff.login(admin.username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');

  const customersRes = await staff.request('/api/staff/support-conversations/customers');
  expect(customersRes.status).toBe(200);
  const customersJson = await customersRes.json() as { data?: { customers?: Array<{ id: number; email: string }> } };
  const target = customersJson.data?.customers?.find((c) => c.email === customer.username);
  if (!target) throw new Error(`Seeded customer ${customer.username} is not in the staff support customer list.`);

  const subject = 'Photo of the engraving';
  const form = new FormData();
  form.append('customer_user_id', String(target.id));
  form.append('subject', subject);
  form.append('image', new Blob([readFileSync(fixtureImagePath)], { type: 'image/png' }), 'engraving-photo.png');
  const createRes = await staff.request('/api/staff/support-conversations', { method: 'POST', body: form });
  expect(createRes.status).toBe(201);
  const created = await createRes.json() as { data: { message: { body: string | null } } };
  expect(created.data.message.body).toBeNull();

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  const row = screen.getByRole('button', new RegExp(subject));
  await expect(row).toContainText('صورة مرفقة', { timeout: 10_000 });
  await row.tap();

  // The approved thread shows the photo as a button named «صورة مرفقة» that opens it.
  const thread = screen.getByRole('main').getByRole('region', subject);
  await expect(thread.getByRole('button', 'صورة مرفقة')).toBeVisible({ timeout: 10_000 });
  const attachment = 'img[src*="/api/customers/support-conversations/"]';
  await expect.poll(() => browser.evaluate((selector) => document.querySelector<HTMLImageElement>(selector)?.naturalWidth ?? 0, attachment)).toBeGreaterThan(0);
  expect(await browser.evaluate((selector) => document.querySelector(selector)?.parentElement?.parentElement?.textContent?.trim() ?? null, attachment)).toBe('');
});

test('a product inquiry sends the primary photo and a plain contact visit starts empty', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/shop');
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    main.getByRole('link', 'Copper Tray').tap(),
  ]);
  const product = (await details.json()).data.product;
  for (let count = 1; count < product.max_quantity; count++) await main.getByRole('button', 'زيادة الكمية').tap();
  await main.getByRole('link', 'تواصل معنا').tap();
  const form = main.getByRole('form', 'رسالة جديدة إلى فريق الدعم');
  await expect(form.getByText(new URL(product.images[0]).pathname.split('/').pop()!)).toBeVisible();
  await expect(form.getByLabel('الموضوع')).toHaveValue('');
  await expect(form.getByLabel('الرسالة')).toHaveValue('');
  const subject = 'Copper Tray quantity inquiry';
  await form.getByLabel('الموضوع').fill(subject);
  await form.getByLabel('الرسالة').fill('Can I order additional trays?');
  const [sent] = await Promise.all([
    browser.waitForResponse('**/api/customers/contact-us'),
    form.getByRole('button', 'إرسال الرسالة').tap(),
  ]);
  expect(sent.status).toBe(201);
  await expect(main.getByRole('region', subject).getByRole('button', 'صورة مرفقة')).toBeVisible();

  await app.open('/contact');
  await main.getByRole('button', 'رسالة جديدة', { exact: true }).tap();
  await expect(form.getByRole('button', 'إرفاق صورة')).toBeVisible();
  await expect(form.getByRole('button', 'إزالة الصورة')).toHaveCount(0);

  await browser.route('**/storage/product-images/*', (route) => route.abort());
  await app.open(`/contact?product=${product.id}`);
  await expect(form.getByRole('button', 'إرسال الرسالة')).toBeEnabled();
  await expect(form.getByRole('button', 'إرفاق صورة')).toBeVisible();
  await expect(screen.getByRole('button', 'إغلاق الإشعار')).toHaveCount(0);
});

// #243: support requests that fail show copy in the page's language, never the server's English.
// Round 2: a list that fails to load is a card with «إعادة المحاولة»; a refused field is named
// under it; a send that fails for any other reason is a Toast.
test('failed support requests show Arabic or English copy, never the server text', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let failList = true;
  await browser.route(/\/api\/customers\/support-conversations(?:\?.*)?$/, async (route) => {
    if (route.request.method !== 'GET' || !failList) {
      await route.fallback();
      return;
    }
    await route.fulfill({ status: 503, json: { message: 'Service Unavailable' } });
  });

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل محادثات الدعم' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(card.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await expect(main).not.toContainText('Service Unavailable');

  // The server allows a 255-character subject: it answers 422 «Validation failed.» with errors.subject.
  await screen.getByLabel('الموضوع').fill('S'.repeat(256));
  await screen.getByLabel('الرسالة').fill('A subject longer than the server accepts.');
  await screen.getByRole('button', 'إرسال الرسالة').tap();
  await expect(main.getByText('الموضوع طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByLabel('الموضوع')).toHaveAttribute('aria-invalid', 'true');
  await expect(screen.getByLabel('الرسالة')).toHaveAttribute('aria-invalid', 'false');
  await expect(main).not.toContainText('Validation failed');

  // The list loads from here on, so the Toast below is the only place its server-error copy shows.
  failList = false;
  await usePreferences(browser, { language: 'en' });
  await screen.getByLabel('Subject').fill('S'.repeat(256));
  await screen.getByLabel('Message').fill('A subject longer than the server accepts.');
  await screen.getByRole('button', 'Send message').tap();
  await expect(main.getByText('The subject is too long. Shorten it and try again.')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByLabel('Subject')).toHaveAttribute('aria-invalid', 'true');
  await expect(main).not.toContainText('Validation failed');

  await browser.route(/\/api\/customers\/contact-us$/, (route) => route.fulfill({ status: 500, json: { message: 'Unable to send support message right now.' } }));
  await screen.getByLabel('Subject').fill('A short subject');
  await screen.getByRole('button', 'Send message').tap();
  await expect(toast(screen, 'Something went wrong on the server. Try again shortly.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Something went wrong on the server. Try again shortly.')).toHaveCount(0);
  await expect(screen.getByLabel('Subject')).toHaveAttribute('aria-invalid', 'false');
  await expect(screen.getByText('Unable to send support message')).toHaveCount(0);
});

// #179: a message shown before the language is switched used to stay in the old language.
test('the messages of the contact page follow a language switch', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  let lists = 0;
  await browser.route(/\/api\/customers\/support-conversations(?:\/linkables)?$/, (route) => {
    lists += 1;
    return route.fulfill({ status: 503, json: { message: 'Service Unavailable' } });
  });
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل محادثات الدعم' });
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.', { timeout: 10_000 });
  await main.getByLabel('ملف الصورة').setInputFiles('tests/support/toast.ts');
  await main.getByRole('button', 'إرسال الرسالة').tap();
  await expect(main.getByText('هذا الحقل مطلوب.')).toHaveCount(2);
  await expect(main.getByText('اكتب الموضوع والرسالة لإرسالها.')).toBeVisible();
  await expect(main.getByText('يُقبل JPG أو PNG أو WebP فقط.')).toBeVisible();

  const asked = lists;
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByRole('alert').filter({ hasText: 'Unable to load your support conversations' })).toContainText('Something went wrong on the server. Try again shortly.');
  await expect(main.getByText('This field is required.')).toHaveCount(2);
  await expect(main.getByText('Write a subject and a message to send it.')).toBeVisible();
  await expect(main.getByText('Only JPG, PNG or WebP photos are accepted.')).toBeVisible();
  await expect(main).not.toContainText(/حدث خطأ|هذا الحقل|يُقبل/);
  // Only the words change: nothing is asked from the server again.
  expect(lists).toBe(asked);

  // The server's own refusal of a field follows the switch too.
  await main.getByLabel('Subject').fill('S'.repeat(256));
  await main.getByLabel('Message', { exact: true }).fill('A subject longer than the server accepts.');
  await main.getByRole('button', 'Send message').tap();
  await expect(main.getByText('The subject is too long. Shorten it and try again.')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('button', / account menu$/i).tap();
  await header.getByRole('radio', 'العربية').tap();
  await expect(main.getByText('الموضوع طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible();
});

// Round 2: a conversation that fails to load is a card with «إعادة المحاولة»; a refused reply body
// is named under the reply box; a reply that fails to send for any other reason is a Toast; a failed
// refresh shows the cards above what is already on screen instead of replacing it.
test('a support conversation that fails to load offers a retry, a refused reply is named under the box, a failed reply is a Toast, and a failed refresh keeps loaded data', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const conversation = {
    id: 92430, subject: 'Round 2 stub conversation', status: 'open', unread_count: 0,
    last_message_at: '2026-12-12T10:00:00Z', linked_record: null,
    last_message: { id: 1, body: 'Stub question', attachments: [] },
  };
  let failThread = true;
  let failList = false;
  await browser.route(/\/api\/customers\/support-conversations(?:\?.*)?$/, (route) => {
    if (route.request.method !== 'GET') return route.fallback();
    return failList
      ? route.fulfill({ status: 503, json: { message: 'Unable to load support conversations.' } })
      : route.fulfill({ status: 200, json: { data: { conversations: [conversation], total_unread_count: 0 } } });
  });
  await browser.route(/\/api\/customers\/support-conversations\/92430$/, (route) => (failThread
    ? route.fulfill({ status: 500, json: { message: 'Unable to load support conversation.' } })
    : route.fulfill({ status: 200, json: { data: { conversation, messages: [
      { id: 1, conversation_id: 92430, sender_role: 'customer', body: 'Thread message 92430', attachments: [], created_at: '2026-12-12T10:00:00Z' },
    ] } } })));
  const replyAnswers = [
    { status: 422, json: { message: 'The body field must not be greater than 5000 characters.', errors: { body: ['The body field must not be greater than 5000 characters.'] } } },
    { status: 500, json: { message: 'Unable to send reply.' } },
  ];
  await browser.route(/\/api\/customers\/support-conversations\/92430\/messages$/, (route) => route.fulfill(replyAnswers.shift()!));

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await main.getByRole('button', /Round 2 stub conversation/).tap();
  const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المحادثة' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(main).not.toContainText('Unable to load support conversation');

  failThread = false;
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText('Thread message 92430')).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveCount(0);

  const replyBox = main.getByLabel('ردّك', { exact: true });
  await replyBox.fill('A reply that will not send');
  await main.getByRole('button', 'إرسال', { exact: true }).tap();
  await expect(main.getByText('الرد طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(replyBox).toHaveAttribute('aria-invalid', 'true');
  // The box names it, and no Toast says it as well.
  await expect(toast(screen, 'الرد طويل جداً')).toHaveCount(0);
  await expect(screen.getByText('must not be greater than')).toHaveCount(0);

  await main.getByRole('button', 'إرسال', { exact: true }).tap();
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
  await expect(replyBox).toHaveValue('A reply that will not send');
  await expect(screen.getByText('Unable to send reply')).toHaveCount(0);

  // Coming back to the tab refreshes the list and the open conversation; both now fail.
  const comeBack = () => browser.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  failList = true;
  failThread = true;
  await comeBack();
  await expect(main.getByRole('alert').filter({ hasText: 'تعذّر تحميل محادثات الدعم' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المحادثة' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', /Round 2 stub conversation/)).toBeVisible();
  await expect(main.getByText('Thread message 92430')).toBeVisible();

  // The same two cards in English.
  failList = false;
  failThread = false;
  await usePreferences(browser, { language: 'en' });
  await main.getByRole('button', /Round 2 stub conversation/).tap();
  await expect(main.getByText('Thread message 92430')).toBeVisible({ timeout: 10_000 });
  failList = true;
  failThread = true;
  await comeBack();
  await expect(main.getByRole('alert').filter({ hasText: 'Unable to load your support conversations' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert').filter({ hasText: 'Unable to load the conversation' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', /Round 2 stub conversation/)).toBeVisible();
  await expect(main.getByText('Thread message 92430')).toBeVisible();
  await expect(main).not.toContainText('Unable to load support conversation');
});
