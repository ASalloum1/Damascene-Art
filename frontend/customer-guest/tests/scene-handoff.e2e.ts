import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { goTo } from './support/header.ts';
import { PLACE_PHOTO, SHOWN_PRODUCT, chooseProduct, expectSceneInOrder, madePicture, makeButton, orderLink, prepareScene, productDialog, whereField } from './support/scene.ts';

// From the page «المنتج في غرفتك» (src/in-room/) into a custom order, and what is sent on the way.

const PROMPTS = ['مشهد اختبار أول', 'مشهد اختبار ثان'];
const GENERATE = /\/api\/customers\/scene\/customer-edit$/;

test('the choice of a product shows an error with retry instead of placeholder products', { session: 'customer' }, async ({ app, browser, screen }) => {
  const dialog = productDialog(screen);
  await app.open('/scene-editor');
  await expect(whereField(screen)).toBeVisible({ timeout: 10_000 });

  // Only the first read fails; the retry reaches the seeded backend.
  let reads = 0;
  await browser.route(/\/api\/customers\/products$/, async (route) => {
    reads += 1;
    if (reads === 1) {
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } });
      return;
    }
    await route.continue();
  });
  await screen.getByRole('main').getByRole('button', 'اختر منتجاً').tap();

  const failure = dialog.getByRole('alert');
  await expect(failure).toContainText('تعذّر تحميل المنتجات', { timeout: 10_000 });
  // A failed read must not offer products of its own.
  await expect(dialog.getByRole('listitem')).toHaveCount(0);

  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Copper Tray' })).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(reads).toBe(2);
});

test('scene handoff sends keepalive before navigation and survives a missing CSRF cookie', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let generatedScenes = 0;
  let usedInOrderRequests = 0;
  let lateBootstrapRequests = 0;

  await browser.addInitScript(`(() => {
    const originalFetch = window.fetch.bind(window);
    window.__sceneKeepaliveCalls = [];
    window.__orderPictures = [];
    window.fetch = (input, init = {}) => {
      const url = typeof input === 'string' ? input : input.url;
      // Once each: React's strict mode of the dev server may ask twice.
      if (url.includes('/test-generated-scene-') && !window.__orderPictures.includes(url)) window.__orderPictures.push(url);
      if (url.includes('/used-in-order')) {
        const cookie = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('XSRF-CUSTOMER='));
        const decoded = cookie ? decodeURIComponent(cookie.slice('XSRF-CUSTOMER='.length)) : null;
        const headers = new Headers(init.headers);
        window.__sceneKeepaliveCalls.push({
          method: init.method,
          credentials: init.credentials,
          keepalive: Boolean(init.keepalive),
          xsrfMatchesCookie: Boolean(decoded) && headers.get('X-XSRF-TOKEN') === decoded,
          editorActionVisibleBeforeNavigation: Boolean(document.querySelector('.rm-answer a[href*="/custom-order"]')),
        });
      }
      return originalFetch(input, init);
    };
  })();`);

  await browser.route(GENERATE, async (route) => {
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
    const width = 100 * Number(/(\d+)\.png$/.exec(route.request.url)![1]);
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="80"><rect width="100%" height="100%" fill="#1d6b52"/></svg>` });
  });
  /** How wide the photo of the order is: the pictures have a width each. */
  const orderPhoto = () => browser.evaluate(() => document.querySelector<HTMLImageElement>('.wr-niche img')?.naturalWidth);

  // The page asks for the CSRF cookie as soon as it opens, so that it is there when the page closes.
  await Promise.all([browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/), app.open('/scene-editor')]);
  await prepareScene(screen, PROMPTS[0]);
  await makeButton(screen).tap();
  await expect(madePicture(screen, PROMPTS[0])).toBeVisible({ timeout: 10_000 });
  await orderLink(screen).tap();

  await expectSceneInOrder(screen);
  expect(usedInOrderRequests).toBe(1);
  await expect.poll(orderPhoto).toBe(100);
  expect(await browser.evaluate('window.__orderPictures')).toEqual(['/test-generated-scene-1.png']);

  const firstDispatch = await browser.evaluate('window.__sceneKeepaliveCalls[0]');
  expect(firstDispatch.method).toBe('POST');
  expect(firstDispatch.credentials).toBe('include');
  expect(firstDispatch.keepalive).toBe(true);
  expect(firstDispatch.xsrfMatchesCookie).toBe(true);
  expect(firstDispatch.editorActionVisibleBeforeNavigation).toBe(true);

  // The product and the photo of the place are still there, so another picture only needs other words.
  await Promise.all([browser.waitForResponse(/\/sanctum\/customers\/csrf-cookie/), goTo(screen, 'المنتج في غرفتك')]);
  await expect(main.getByRole('region', 'المنتج', { exact: true }).getByText(SHOWN_PRODUCT, { exact: true })).toBeVisible();
  await expect(main.getByRole('img', 'صورة المكان التي اخترتها')).toBeVisible();
  await whereField(screen).fill(PROMPTS[1]);
  await expect(makeButton(screen)).toBeEnabled({ timeout: 10_000 });
  await makeButton(screen).tap();
  await expect(madePicture(screen, PROMPTS[1])).toBeVisible({ timeout: 10_000 });

  await browser.clearCookies({ name: 'XSRF-CUSTOMER' });
  await browser.route(/\/sanctum\/customers\/csrf-cookie$/, async (route) => {
    lateBootstrapRequests += 1;
    await route.fulfill({ status: 204 });
  });
  await orderLink(screen).tap();

  await expectSceneInOrder(screen);
  // The order was not sent, and the new picture takes the place of the first one in it.
  await expect.poll(orderPhoto).toBe(200);
  expect(await browser.evaluate('window.__orderPictures')).toEqual(['/test-generated-scene-1.png', '/test-generated-scene-2.png']);
  expect(lateBootstrapRequests).toBe(0);
  expect(usedInOrderRequests).toBe(1);
  const dispatches = await browser.evaluate('window.__sceneKeepaliveCalls');
  expect(dispatches).toHaveLength(1);
});

test('a second press while a picture is made sends nothing, and leaving aborts the request', { session: 'customer' }, async ({ app, browser, screen }) => {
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
  await browser.route(GENERATE, async (route) => {
    markGenerationRequestSeen();
    await generationRequestReleased;
    await route.fulfill({ status: 200, json: { id: 93001, image_url: '/late-scene-result.png' } }).catch(() => {});
  });

  try {
    await app.open('/scene-editor');
    await prepareScene(screen, PROMPTS[0]);
    await makeButton(screen).tap();
    await generationRequestSeen;

    // The button says that it is busy. A press that comes all the same, by the keyboard too, does nothing.
    const busy = main.getByRole('button', 'نصنع الصورة الآن…');
    await expect(busy).toBeDisabled();
    await browser.evaluate(() => {
      const button = [...document.querySelectorAll('main button')].find((one) => one.textContent === 'نصنع الصورة الآن…');
      if (!(button instanceof HTMLButtonElement)) throw new Error('The busy button was not found');
      button.click();
    });
    expect(await browser.evaluate('window.__sceneGenerationLifecycle')).toEqual({ requests: 1, aborted: 0 });
    // Half a minute is long, so the page says it, and a clock that runs says that the work goes on.
    const waiting = main.getByRole('region', 'صورتك');
    await expect(waiting.getByRole('status')).toHaveText('نصنع الصورة الآن… تحتاج عادةً إلى نحو نصف دقيقة، وأحياناً أكثر.');
    await expect(waiting.getByText(/^0:0[2-9]$/)).toBeVisible({ timeout: 10_000 });

    await goTo(screen, 'المتجر');
    await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
    expect(await browser.evaluate('window.__sceneGenerationLifecycle')).toEqual({ requests: 1, aborted: 1 });
  } finally {
    releaseGenerationRequest();
  }
  await expect(browser).toHaveURL(/\/shop$/);
});

// The products carry addresses of the backend's own origin (APP_URL), so the page must read a photo through its own.
// The server takes the product's photo by its number: only the photo of the place is sent.
test('a product is shown with its photo through the storefront, and only its number is sent', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.addInitScript(`(() => {
    window.__sent = [];
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      if (init.body instanceof FormData) window.__sent.push(Object.fromEntries([...init.body].map(([name, value]) => [name, value instanceof File ? 'file ' + value.name : value])));
      return originalFetch(input, init);
    };
  })();`);
  await app.open('/scene-editor');
  await expect(whereField(screen)).toBeVisible({ timeout: 10_000 });

  const [listed] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/products$/),
    chooseProduct(screen),
  ]);
  const product = (await listed.json()).data.products.find((one: { name: string }) => one.name === SHOWN_PRODUCT);
  const address = new URL(product.images?.[0] || product.image);
  const pageOrigin = await browser.evaluate(() => window.location.origin);
  expect(address.pathname.startsWith('/storage/')).toBe(true);
  expect(address.origin).not.toBe(pageOrigin);
  // Its photo stands in its slot, loaded.
  await expect.poll(() => browser.evaluate(() => {
    const photo = document.querySelector<HTMLImageElement>('.rm-slot .rm-frame img');
    return photo?.complete && photo.naturalWidth > 0 ? new URL(photo.currentSrc).origin : null;
  })).toBe(pageOrigin);

  await prepareScene(screen, 'ضع المنتج على رف خشبي');
  const [generated] = await Promise.all([browser.waitForResponse(GENERATE), makeButton(screen).tap()]);
  expect(generated.status).toBe(200);
  expect(await browser.evaluate('window.__sent')).toEqual([
    { source_type: 'catalog', source_product_id: String(product.id), place: 'file reference.png', prompt: 'ضع المنتج على رف خشبي' },
  ]);
  await expect(madePicture(screen, 'ضع المنتج على رف خشبي')).toBeVisible({ timeout: 10_000 });
});

// Path C through the backend and the e2e stack's scene-service stand-in, which answers with a JPEG.
test('a customer makes a picture through the service, saves it as JPEG and sends it as a custom order', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const words = 'ضع المنتج على طاولة رخامية في ضوء الصباح';
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/scene-editor');
  await prepareScene(screen, words);
  const [generated] = await Promise.all([browser.waitForResponse(GENERATE), makeButton(screen).tap()]);
  expect(generated.status).toBe(200);
  const scene = await generated.json();
  await expect(madePicture(screen, words)).toBeVisible({ timeout: 10_000 });
  // The image is in the tree before it finishes loading, so wait for the decoded 48-px stand-in.
  await expect.poll(() => browser.evaluate(() => {
    const image = document.querySelector<HTMLImageElement>('.rm-answer figure img');
    return Boolean(image?.complete && image.naturalWidth === 48);
  })).toBe(true);

  const download = await browser.waitForDownload(() => main.getByRole('button', 'احفظ الصورة').tap());
  expect(download.suggestedFilename).toBe(`damascene-scene-${scene.id}.jpg`);

  // The keepalive mark outlives the page change, so the backend answer is read through the route.
  const marks: { status: number; body: unknown }[] = [];
  await browser.route(new RegExp(`/api/customers/scene/customer-edit/${scene.id}/used-in-order$`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    marks.push({ status: response.status, body });
    await route.fulfill({ status: response.status, json: body });
  });
  await orderLink(screen).tap();
  await expect.poll(() => marks.length).toBe(1);
  expect(marks[0]).toEqual({ status: 200, body: { ok: true } });
  await expectSceneInOrder(screen);
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await main.getByRole('button', 'التالي: مراجعة وإرسال').tap();
  await expect(main.getByRole('heading', 'راجع طلبك ثم أرسله')).toBeVisible();
  const [sent] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/special-orders$/),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(sent.status).toBe(201);
  await expect(main.getByRole('heading', 'وصلنا طلبك')).toBeVisible({ timeout: 10_000 });
});

test('the room page and the custom order work in English at 390×844 with 0-9 digits', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const words = 'Put the product on a marble table in morning light';
  // Interface text left in Arabic is not looked for: the test shop's names may be Arabic.
  const readsWell = async () => {
    expect(await main.textContent()).not.toMatch(/[٠-٩۰-۹]/);
    expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  };
  const { data } = await (await fetch(new URL('/api/customers/products', app.baseUrl))).json();
  const product = data.products.find((one: { name: string }) => one.name === SHOWN_PRODUCT);
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));

  // As from the product's own page: the address names it, and forgets it once it is chosen.
  await app.open(`/scene-editor?product=${product.id}`);
  await expect(main.getByRole('region', 'The product').getByRole('button', 'Change the product')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'The product')).toContainText(product.english_name ?? product.name);
  await expect(browser).toHaveURL(/\/scene-editor$/);
  await main.getByRole('button', 'Add a photo of the place').setInputFiles(PLACE_PHOTO);
  await expect(main.getByRole('img', 'The photo of the place that you chose')).toBeVisible();
  await main.getByRole('textbox', /^Where should we put it\?/).fill(words);
  await main.getByRole('button', 'Make the picture').tap();
  await expect(main.getByRole('region', 'Your picture').getByRole('img', words)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'Pictures you made').getByRole('heading', 'Pictures you made')).toBeVisible();
  await expect(main.getByRole('button', `Show the picture: ${words}`)).toBeVisible();
  await readsWell();

  await expect(main.getByRole('button', 'Add to cart')).toBeVisible();
  await main.getByRole('link', 'Order it with your name or a change').tap();
  await expect(browser).toHaveURL(`/custom-order?product=${product.id}`);
  await expect(main.getByRole('heading', 'What shall we make for you?')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('group', 'Product 1')).toContainText(product.english_name ?? product.name);
  await main.getByRole('button', 'Next: Budget and photo').tap();
  await expect(main.getByRole('heading', 'About how much would you spend?')).toBeVisible();
  await expect(main.getByText('The picture you made of the product in your room is attached')).toBeVisible({ timeout: 10_000 });
  await readsWell();
});
