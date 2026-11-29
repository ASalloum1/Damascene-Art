import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('store manager session survives reload and ends on logout', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('button', 'تسجيل الخروج')).toBeVisible({ timeout: 10_000 });
  const [themes] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/themes'),
    screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'مشهد تسويقي').tap(),
  ]);
  expect(themes.status).toBe(200);
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('button', 'تسجيل الخروج')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('same staff identity stays mounted but hidden until a bfcache session check succeeds', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'الملف الشخصي').tap();
  await expect(screen.getByRole('button', 'تغيير الصورة')).toBeVisible();
  const draftName = screen.getByLabel('الاسم الأول');
  await draftName.fill('مسودة غير محفوظة');
  let releaseAvatarUpload = () => {};
  let avatarUploadIntercepted = () => {};
  const avatarUploadStarted = new Promise<void>((resolve) => { avatarUploadIntercepted = resolve; });
  const heldAvatarUpload = new Promise<void>((resolve) => { releaseAvatarUpload = resolve; });
  await browser.route('**/api/store-manager/profile/avatar', async (route) => {
    avatarUploadIntercepted();
    await heldAvatarUpload;
    await route.fulfill({ status: 200, json: { data: {} } });
  });
  await browser.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const transfer = new DataTransfer();
    transfer.items.add(new File(['draft'], 'draft.png', { type: 'image/png' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await avatarUploadStarted;
  expect(await browser.evaluate(() => document.querySelector<HTMLInputElement>('input[type=file]')?.files?.length)).toBe(0);
  expect(await browser.evaluate(() => document.querySelector<HTMLImageElement>('img[alt="الصورة الشخصية"]')?.src.startsWith('blob:') ?? false)).toBe(true);

  let releaseSessionCheck = () => {};
  let releaseResponse!: () => void;
  let intercepted!: () => void;
  const interceptedRequest = new Promise<void>((resolve) => { intercepted = resolve; });
  const heldResponse = new Promise<void>((resolve) => { releaseResponse = resolve; releaseSessionCheck = resolve; });
  await browser.route('**/api/staff/me', async (route) => {
    intercepted();
    await heldResponse;
    await route.continue();
  });
  try {
    await browser.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await interceptedRequest;
    expect(await browser.evaluate(() => document.getElementById('root')?.hidden)).toBe(true);
    expect(await browser.evaluate(() => {
      const wrapper = document.querySelector<HTMLElement>('#root [inert]');
      return Boolean(wrapper?.hidden && wrapper.getAttribute('aria-hidden') === 'true');
    })).toBe(true);
    expect(await browser.evaluate(() => {
      const label = Array.from(document.querySelectorAll('label')).find((item) => item.textContent?.trim() === 'الاسم الأول');
      return label ? (document.getElementById(label.htmlFor) as HTMLInputElement | null)?.value : undefined;
    })).toBe('مسودة غير محفوظة');
    expect(await browser.evaluate(() => document.querySelector<HTMLImageElement>('img[alt="الصورة الشخصية"]')?.src.startsWith('blob:') ?? false)).toBe(true);
    const responsePromise = browser.waitForResponse('**/api/staff/me');
    releaseResponse();
    const response = await responsePromise;
    expect(response.status).toBe(200);
    await expect(screen.getByRole('button', 'تغيير الصورة')).toBeVisible();
    expect(await browser.evaluate(() => document.getElementById('root')?.hidden)).toBe(false);
    await expect(draftName).toHaveValue('مسودة غير محفوظة');
    expect(await browser.evaluate(() => document.querySelector<HTMLImageElement>('img[alt="الصورة الشخصية"]')?.src.startsWith('blob:') ?? false)).toBe(true);
  } finally {
    releaseSessionCheck();
    const avatarResponsePromise = browser.waitForResponse('**/api/store-manager/profile/avatar');
    releaseAvatarUpload();
    await avatarResponsePromise;
  }
});

test('online manager opens the online dashboard with a staff session', async ({ app, screen }) => {
  const online = credentials.user('online');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(online.username);
  await screen.getByLabel('كلمة المرور').fill(online.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('heading', 'لوحة الأونلاين')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('avatar upload uses a staff cookie without a bearer token', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'الملف الشخصي').tap();
  await expect(screen.getByRole('button', 'تغيير الصورة')).toBeVisible();
  let authorization: string | undefined;
  let csrf: string | undefined;
  await browser.route('**/api/store-manager/profile/avatar', async (route) => {
    authorization = route.request.headers.authorization;
    csrf = route.request.headers['x-xsrf-token'];
    await route.fulfill({ status: 200, json: { data: {} } });
  });
  await browser.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const transfer = new DataTransfer();
    transfer.items.add(new File(['image'], 'avatar.png', { type: 'image/png' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(screen.getByText('تم تحديث الصورة الشخصية')).toBeVisible();
  expect(authorization).toBeUndefined();
  expect(Boolean(csrf)).toBe(true);
});
