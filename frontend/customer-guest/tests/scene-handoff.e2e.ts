import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const REFERENCE_IMAGE = 'tests/fixtures/reference.png';
const PROMPTS = ['مشهد اختبار أول', 'مشهد اختبار ثان'];

test('scene handoff sends keepalive before navigation and survives a missing CSRF cookie', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  let generatedScenes = 0;
  let usedInOrderRequests = 0;
  let lateBootstrapRequests = 0;

  await browser.addInitScript(`(() => {
    const originalFetch = window.fetch.bind(window);
    window.__sceneKeepaliveCalls = [];
    window.fetch = (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/used-in-order')) {
        const cookie = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('XSRF-CUSTOMER='));
        const decoded = cookie ? decodeURIComponent(cookie.slice('XSRF-CUSTOMER='.length)) : null;
        const headers = new Headers(init.headers);
        window.__sceneKeepaliveCalls.push({
          method: init.method,
          credentials: init.credentials,
          keepalive: init.keepalive,
          xsrfMatchesCookie: Boolean(decoded) && headers.get('X-XSRF-TOKEN') === decoded,
          editorActionVisibleBeforeNavigation: Array.from(document.querySelectorAll('button')).some(button => button.textContent?.includes('استخدم للطلب الخاص')),
        });
      }
      return originalFetch(input, init);
    };
  })();`);

  await browser.route(/\/api\/customers\/scene\/customer-edit$/, async (route) => {
    generatedScenes += 1;
    await route.fulfill({ status: 200, json: {
      id: 92000 + generatedScenes,
      image_url: `/test-generated-scene-${generatedScenes}.png`,
    } });
  });
  await browser.route(/\/api\/customers\/scene\/customer-edit\/\d+\/used-in-order$/, async (route) => {
    usedInOrderRequests += 1;
    await route.fulfill({ status: 419, json: { code: 'csrf_mismatch' } });
  });
  await browser.route(/\/test-generated-scene-\d+\.png$/, async (route) => {
    await route.fulfill({ path: REFERENCE_IMAGE });
  });

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  const initialCsrfPrime = browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/);
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await initialCsrfPrime;
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();

  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill(PROMPTS[0]);
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'استخدم للطلب الخاص').tap();

  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  await expect(main.getByText('تم استخدام الصورة من محرر المشاهد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'تم اختيار: test-generated-scene-1.png')).toBeVisible();
  await expect(main.getByLabel('وصف القطعة المطلوبة')).toHaveValue(PROMPTS[0]);
  expect(usedInOrderRequests).toBe(1);

  const firstDispatch = await browser.evaluate('window.__sceneKeepaliveCalls[0]');
  expect(firstDispatch.method).toBe('POST');
  expect(firstDispatch.credentials).toBe('include');
  expect(firstDispatch.keepalive).toBe(true);
  expect(firstDispatch.xsrfMatchesCookie).toBe(true);
  expect(firstDispatch.editorActionVisibleBeforeNavigation).toBe(true);

  const nextCsrfPrime = browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/);
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await nextCsrfPrime;
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill(PROMPTS[1]);
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });

  await browser.clearCookies({ name: 'XSRF-CUSTOMER' });
  await browser.route(/\/sanctum\/customers\/csrf-cookie$/, async (route) => {
    lateBootstrapRequests += 1;
    await route.fulfill({ status: 204 });
  });
  await main.getByRole('button', 'استخدم للطلب الخاص').tap();

  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  await expect(main.getByText('تم استخدام الصورة من محرر المشاهد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'تم اختيار: test-generated-scene-2.png')).toBeVisible();
  await expect(main.getByLabel('وصف القطعة المطلوبة')).toHaveValue(PROMPTS[1]);
  expect(lateBootstrapRequests).toBe(0);
  expect(usedInOrderRequests).toBe(1);
  const dispatches = await browser.evaluate('window.__sceneKeepaliveCalls');
  expect(dispatches).toHaveLength(1);
});
