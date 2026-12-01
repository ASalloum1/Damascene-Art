import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const REFERENCE_IMAGE = 'tests/fixtures/reference.png';
const PROMPTS = ['مشهد اختبار أول', 'مشهد اختبار ثان'];

test('catalog source aborts its read after switching tabs', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  let markCatalogRequestSeen = () => {};
  const catalogRequestSeen = new Promise<void>((resolve) => { markCatalogRequestSeen = resolve; });
  let releaseCatalogRequest = () => {};
  const catalogRequestReleased = new Promise<void>((resolve) => { releaseCatalogRequest = resolve; });

  await app.open('/');
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
  await browser.evaluate(() => {
    const audit = window as typeof window & { catalogReadLifecycle?: { requests: number; aborted: number } };
    const originalFetch = window.fetch.bind(window);
    audit.catalogReadLifecycle = { requests: 0, aborted: 0 };
    window.fetch = (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (new URL(rawUrl, window.location.href).pathname === '/api/customers/products') {
        audit.catalogReadLifecycle!.requests += 1;
        init?.signal?.addEventListener('abort', () => {
          audit.catalogReadLifecycle!.aborted += 1;
        }, { once: true });
      }
      return originalFetch(input, init);
    };
  });
  await browser.route('**/api/customers/products', async (route) => {
    markCatalogRequestSeen();
    await catalogRequestReleased;
    await route.fulfill({ status: 200, json: { data: { products: [] } } });
  });

  try {
    await main.getByRole('tab', 'من الكتالوج').tap();
    await catalogRequestSeen;
    await main.getByRole('tab', 'رفع من الجهاز').tap();
    const lifecycle = await browser.evaluate(() => (
      (window as typeof window & { catalogReadLifecycle?: { requests: number; aborted: number } }).catalogReadLifecycle
    ));
    expect(lifecycle).toEqual({ requests: 1, aborted: 1 });
  } finally {
    releaseCatalogRequest();
  }
});

test('scene handoff sends keepalive before navigation and survives a missing CSRF cookie', { session: 'customer' }, async ({ app, browser, screen }) => {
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

test('catalog preparation locks duplicate generation and aborts before POST when leaving', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  let markDetailsRequestSeen = () => {};
  const detailsRequestSeen = new Promise<void>((resolve) => { markDetailsRequestSeen = resolve; });
  let releaseDetailsRequest = () => {};
  const detailsRequestReleased = new Promise<void>((resolve) => { releaseDetailsRequest = resolve; });

  await browser.addInitScript(`(() => {
    window.__scenePreparationLifecycle = { detailsRequests: 0, detailsAborts: 0, generationRequests: 0 };
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      const request = input instanceof Request ? input : null;
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const pathname = new URL(rawUrl, window.location.href).pathname;
      const method = (init.method || request?.method || 'GET').toUpperCase();
      if (pathname === '/api/customers/products/details' && method === 'POST') {
        window.__scenePreparationLifecycle.detailsRequests += 1;
        init.signal?.addEventListener('abort', () => {
          window.__scenePreparationLifecycle.detailsAborts += 1;
        }, { once: true });
      }
      if (pathname === '/api/customers/scene/customer-edit' && method === 'POST') {
        window.__scenePreparationLifecycle.generationRequests += 1;
      }
      return originalFetch(input, init);
    };
  })();`);

  await browser.route(/\/api\/customers\/products$/, async (route) => {
    await route.fulfill({ status: 200, json: { data: { products: [
      { id: 92001, name: 'Catalog source product', image: null },
    ] } } });
  });
  await browser.route(/\/api\/customers\/products\/details$/, async (route) => {
    markDetailsRequestSeen();
    await detailsRequestReleased;
    await route.fulfill({ status: 200, json: { data: { product: { image: '/catalog-source.png' } } } }).catch(() => {});
  });
  await browser.route(/\/catalog-source\.png$/, async (route) => {
    await route.fulfill({ path: REFERENCE_IMAGE });
  });
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, async (route) => {
    await route.fulfill({ status: 500, json: { error_code: 'test_unexpected_generation' } });
  });

  try {
    await app.open('/');
    await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

    const csrfPrime = browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/);
    await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
    await csrfPrime;
    await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
    await main.getByRole('tab', 'من الكتالوج').tap();
    await main.getByRole('option', 'Catalog source product').tap();
    await main.getByLabel('وصف المشهد').fill(PROMPTS[0]);
    await main.getByRole('button', 'توليد المشهد').tap();
    await detailsRequestSeen;

    const secondTap = await browser.evaluate(() => {
      const button = Array.from(document.querySelectorAll('button')).find((candidate) => (
        candidate.className.includes('generateBtn')
      ));
      if (!(button instanceof HTMLButtonElement)) throw new Error('Generate button was not found');
      const disabled = button.disabled;
      button.click();
      const lifecycle = (window as typeof window & {
        __scenePreparationLifecycle: { detailsRequests: number; detailsAborts: number; generationRequests: number };
      }).__scenePreparationLifecycle;
      return { disabled, detailsRequests: lifecycle.detailsRequests };
    });

    await main.getByRole('button', 'العودة').tap();
    await expect(main.getByRole('heading', 'محرّر المشهد')).toHaveCount(0);
    const lifecycle = await browser.evaluate(() => (
      (window as typeof window & {
        __scenePreparationLifecycle: { detailsRequests: number; detailsAborts: number; generationRequests: number };
      }).__scenePreparationLifecycle
    ));

    expect(secondTap).toEqual({ disabled: true, detailsRequests: 1 });
    expect(lifecycle).toEqual({ detailsRequests: 1, detailsAborts: 1, generationRequests: 0 });
  } finally {
    releaseDetailsRequest();
  }
});

test('leaving during scene generation aborts the client request and keeps the new route active', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  let markGenerationRequestSeen = () => {};
  const generationRequestSeen = new Promise<void>((resolve) => { markGenerationRequestSeen = resolve; });
  let releaseGenerationRequest = () => {};
  const generationRequestReleased = new Promise<void>((resolve) => { releaseGenerationRequest = resolve; });

  await browser.addInitScript(`(() => {
    window.__sceneGenerationLifecycle = { requests: 0, aborted: 0 };
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const pathname = new URL(rawUrl, window.location.href).pathname;
      const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (pathname === '/api/customers/scene/customer-edit' && method === 'POST') {
        window.__sceneGenerationLifecycle.requests += 1;
        init.signal?.addEventListener('abort', () => {
          window.__sceneGenerationLifecycle.aborted += 1;
        }, { once: true });
      }
      return originalFetch(input, init);
    };
  })();`);
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, async (route) => {
    markGenerationRequestSeen();
    await generationRequestReleased;
    await route.fulfill({ status: 200, json: { id: 93001, image_url: '/late-scene-result.png' } }).catch(() => {});
  });

  try {
    await app.open('/');
    await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
    const csrfPrime = browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/);
    await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
    await csrfPrime;
    await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
    await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
    await main.getByLabel('وصف المشهد').fill(PROMPTS[0]);
    await main.getByRole('button', 'توليد المشهد').tap();
    await generationRequestSeen;

    await main.getByRole('button', 'العودة').tap();
    await expect(main.getByRole('heading', 'محرّر المشهد')).toHaveCount(0);
    const lifecycle = await browser.evaluate(() => (
      (window as typeof window & { __sceneGenerationLifecycle: { requests: number; aborted: number } }).__sceneGenerationLifecycle
    ));
    expect(lifecycle).toEqual({ requests: 1, aborted: 1 });
  } finally {
    releaseGenerationRequest();
  }
});
