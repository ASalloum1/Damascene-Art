import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { next, pickProduct, requestLine, stepHeading } from './support/customOrderForm.ts';

const REFERENCE_IMAGE = 'tests/fixtures/reference.png';
const PROMPTS = ['مشهد اختبار أول', 'مشهد اختبار ثان'];

/**
 * After «استخدم في طلب مخصص»: the form opens on the product step with the prompt on
 * line 1; with «أخرى» picked, «الميزانية والصورة» shows the scene's photo.
 */
async function expectSceneOnPhotoStep(screen, main, prompt: string, chosen: string | RegExp) {
  await expect(stepHeading(main, 'المنتج')).toBeVisible({ timeout: 10_000 });
  await expect(requestLine(main, 1).getByLabel('صِف ما تحتاجه')).toHaveValue(prompt);
  await pickProduct(screen, main, 1, 'أخرى');
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('تم استخدام الصورة من محرر المشاهد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(chosen)).toBeVisible();
}

test('the catalog popup aborts its read when the customer closes it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  let markCatalogRequestSeen = () => {};
  const catalogRequestSeen = new Promise<void>((resolve) => { markCatalogRequestSeen = resolve; });
  let releaseCatalogRequest = () => {};
  const catalogRequestReleased = new Promise<void>((resolve) => { releaseCatalogRequest = resolve; });

  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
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
    await main.getByRole('button', 'اختيار من الكتالوج').tap();
    const popup = screen.getByRole('dialog', 'اختر منتجاً من الكتالوج');
    await expect(popup).toBeVisible();
    await catalogRequestSeen;
    await popup.getByRole('button', 'إغلاق').tap();
    await expect(popup).toHaveCount(0);
    const lifecycle = await browser.evaluate(() => (
      (window as typeof window & { catalogReadLifecycle?: { requests: number; aborted: number } }).catalogReadLifecycle
    ));
    expect(lifecycle).toEqual({ requests: 1, aborted: 1 });
  } finally {
    releaseCatalogRequest();
  }
});

test('the catalog popup shows an error with retry instead of placeholder products', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  // The popup is portalled to <body>, outside <main>.
  const popup = screen.getByRole('dialog', 'اختر منتجاً من الكتالوج');
  const catalog = popup.getByRole('listbox', 'اختر منتجًا');
  let catalogReads = 0;

  // Only the first read fails; the retry reaches the seeded backend.
  await browser.route(/\/api\/customers\/products$/, async (route) => {
    catalogReads += 1;
    if (catalogReads === 1) {
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } });
      return;
    }
    await route.continue();
  });

  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await main.getByRole('button', 'اختيار من الكتالوج').tap();

  const failure = popup.getByRole('alert');
  await expect(failure).toContainText('تعذّر تحميل المنتجات', { timeout: 10_000 });
  // A failed read must not offer the old static placeholder products.
  await expect(catalog.getByRole('option')).toHaveCount(0);

  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(catalog.getByRole('option', 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(popup.getByRole('alert')).toHaveCount(0);
  expect(catalogReads).toBe(2);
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
          editorActionVisibleBeforeNavigation: Array.from(document.querySelectorAll('button')).some(button => button.textContent?.includes('استخدم في طلب مخصص')),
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
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });

  const initialCsrfPrime = browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/);
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await initialCsrfPrime;
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();

  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill(PROMPTS[0]);
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'استخدم في طلب مخصص').tap();

  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  await expectSceneOnPhotoStep(screen, main, PROMPTS[0], 'تم اختيار: test-generated-scene-1.png');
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
  await main.getByRole('button', 'استخدم في طلب مخصص').tap();

  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  await expectSceneOnPhotoStep(screen, main, PROMPTS[1], 'تم اختيار: test-generated-scene-2.png');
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
    await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });

    const csrfPrime = browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/);
    await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
    await csrfPrime;
    await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
    await main.getByRole('button', 'اختيار من الكتالوج').tap();
    await screen.getByRole('dialog', 'اختر منتجاً من الكتالوج').getByRole('option', 'Catalog source product').tap();
    await main.getByLabel('وصف المشهد').fill(PROMPTS[0]);
    await main.getByRole('button', 'توليد المشهد').tap();
    await detailsRequestSeen;

    const secondTap = await browser.evaluate(() => {
      const button = document.querySelector('main button[aria-label="توليد المشهد"]');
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
    await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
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

// The catalog source reads the product photo from the absolute APP_URL (backend origin) that
// product details return, so the page must read it through its own origin.
test('a catalog product photo from the backend origin is read through the storefront and generates a scene', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();

  await main.getByRole('button', 'اختيار من الكتالوج').tap();
  await screen.getByRole('dialog', 'اختر منتجاً من الكتالوج').getByRole('option', 'E2E Scene Gallery Product').tap();
  // The chosen product's photo goes in the photo box.
  await expect(main.getByRole('img', 'E2E Scene Gallery Product')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('وصف المشهد').fill('ضع القطعة على رف خشبي');
  const [details, generated] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/products\/details$/),
    browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  const product = (await details.json()).data.product;
  const imageUrl = new URL(product.images?.[0] || product.image);
  const pageOrigin = await browser.evaluate(() => window.location.origin);
  expect(imageUrl.pathname.startsWith('/storage/')).toBe(true);
  expect(imageUrl.origin).not.toBe(pageOrigin);

  expect(generated.status).toBe(200);
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('تعذّر تحميل صورة المنتج المختار. حاول مرة أخرى.')).toHaveCount(0);
});

// Path C through the backend and the e2e stack's scene-service stand-in, which answers with a JPEG.
test('a customer generates a scene through the service, downloads it as JPEG and sends it as a custom order', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();

  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill('ضع القطعة على طاولة رخامية في ضوء الصباح');
  const [generated] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generated.status).toBe(200);
  const scene = await generated.json();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  // The image is in the tree before it finishes loading, so wait for the decoded 48-px stand-in.
  await expect.poll(() => browser.evaluate(() => {
    const image = document.querySelector('img[alt="المشهد المُولَّد"]') as HTMLImageElement | null;
    return Boolean(image?.complete && image.naturalWidth === 48);
  })).toBe(true);

  const download = await browser.waitForDownload(() => main.getByRole('button', 'تنزيل').tap());
  expect(download.suggestedFilename).toBe(`damascene-scene-${scene.id}.jpg`);
  await app.screenshot('scene-editor-result-ar-light-1280');

  // The keepalive mark outlives the page change, so the backend answer is read through the route.
  const marks: { status: number; body: unknown }[] = [];
  await browser.route(new RegExp(`/api/customers/scene/customer-edit/${scene.id}/used-in-order$`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    marks.push({ status: response.status, body });
    await route.fulfill({ status: response.status, json: body });
  });
  await main.getByRole('button', 'استخدم في طلب مخصص').tap();
  await expect.poll(() => marks.length).toBe(1);
  expect(marks[0]).toEqual({ status: 200, body: { ok: true } });
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  await expectSceneOnPhotoStep(screen, main, 'ضع القطعة على طاولة رخامية في ضوء الصباح', /^تم اختيار: .+\.jpg$/);
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await next(main, 'مراجعة وإرسال');
  await main.getByRole('button', 'إرسال الطلب').tap();
  await expect(main.getByRole('heading', 'أُرسل طلبك المخصص')).toBeVisible({ timeout: 10_000 });
});

test('the scene editor and custom order page work in English at 390×844 with 0-9 digits', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
  await app.open('/scene-editor');
  await expect(main.getByRole('heading', 'Scene Editor')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /Drag a photo here or click to choose/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('Scene description').fill('Put the piece on a marble table in morning light');
  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated scene')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'Generation history').getByRole('heading', 'My previous generations')).toBeVisible();
  const editorText = await main.textContent() ?? '';
  expect(/[٠-٩۰-۹]/.test(editorText)).toBe(false);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await browser.evaluate(() => document.querySelector('img[alt="Generated scene"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('scene-editor-result-en-390');

  await main.getByRole('button', 'Use in a custom order').tap();
  await expect(main.getByRole('heading', 'Custom order')).toBeVisible();
  // The scene editor opens the custom order on its product step, with the prompt on line 1.
  await expect(main.getByRole('heading', /Product$/)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('Describe what you need')).toHaveValue('Put the piece on a marble table in morning light');
  await main.getByRole('button', /^Product/).tap();
  await screen.getByRole('dialog', 'Choose a product').getByRole('button', /^Other/).tap();
  await main.getByRole('button', 'Next').tap();
  await expect(main.getByRole('heading', /Budget and photo$/)).toBeVisible();
  await expect(main.getByText('The photo from the scene editor is attached')).toBeVisible({ timeout: 10_000 });
  const orderText = await main.textContent() ?? '';
  expect(/[٠-٩۰-۹]/.test(orderText)).toBe(false);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await app.screenshot('custom-order-from-scene-en-390');
  await browser.evaluate(() => localStorage.removeItem('damascene.auth.customer.language.v1'));
});
