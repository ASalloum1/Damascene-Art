import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { submitStaffLogin } from './support/staffSignIn';
import { checkPhotoConfirmation, publishedPhotos } from '../../tests/support/savedPhoto.ts';

// #131 owner review: every add and edit window shows «مشهد تسويقي» directly under its gallery from the
// moment it opens (approved #98 design A, prototype/product-multi-images @ e13c4f18: "waiting for a
// product photo", then "source photo ready"); the toasts these windows raise follow the window's
// language and direction; and the gallery lightbox shows the full photo.
const PHOTO = 'tests/fixtures/product-request.png';
const LARGE_PHOTO = 'tests/fixtures/gallery-landscape.png';

// This stack serves both staff catalog routes through the same gateway.
for (const role of ['admin', 'online'] as const) {
  test(`${role} keeps the catalog gallery fixed behind photo confirmation in both languages and themes`, async ({ app, browser, screen }) => {
    const root = role === 'admin' ? '/admin/' : '/store/';
    await submitStaffLogin({ app, browser, screen }, credentials.user(role));
    await expect(browser).toHaveURL(root);
    for (const language of ['ar', 'en']) {
      for (const theme of ['light', 'dark']) {
        const english = language === 'en';
        await browser.setViewport({ width: 1440, height: 900 });
        await browser.evaluate(([lang, mode]) => {
          localStorage.setItem('damascene.auth.staff.language.v1', lang);
          localStorage.setItem('damascene.auth.staff.theme.v1', mode);
        }, [language, theme]);
        await app.open(`${root}products?tab=catalog`);
        const main = screen.getByRole('main');
        await main.getByLabel(english ? 'Search name or QR...' : 'بحث عن منتج أو رمز QR...').fill('Copper Tray');
        const row = main.getByRole('row').filter({ hasText: 'Copper Tray' });
        await row.getByRole('button', english ? 'Options' : 'خيارات').tap();
        await screen.getByRole('menuitem', english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره').tap();
        const gallery = screen.getByRole('region', english ? 'Manage Product Photos' : 'إدارة صور المنتج');
        await expect(gallery.getByRole('article')).toHaveCount(2);
        expect(await browser.evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]')!;
          return dialog.getAttribute('data-theme') ?? dialog.closest('[data-auth-theme]')?.getAttribute('data-auth-theme');
        })).toBe(theme);
        await checkPhotoConfirmation({ browser, screen, gallery, expect }, 2, english);
        await screen.getByRole('dialog').getByRole('button', english ? 'Close' : 'إغلاق', { exact: true }).tap();
      }
    }
  });
}

async function usePreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open('/store/');
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/store/?window-states=${language}-${theme}`);
}

/** The scene section sits after the gallery and before the product name field, inside the open window. */
async function expectSceneUnderGallery(browser, galleryName: string, sceneName: string, nameLabel: string) {
  expect(await browser.evaluate(([gallery, scene, label]) => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const regions = [...(dialog?.querySelectorAll('section[aria-label], section[aria-labelledby]') ?? [])];
    const named = (name: string) => regions.find((node) => node.getAttribute('aria-label') === name
      || document.getElementById(node.getAttribute('aria-labelledby') ?? '')?.textContent === name);
    const galleryNode = named(gallery);
    const sceneNode = named(scene);
    const nameField = [...(dialog?.querySelectorAll('label') ?? [])].find((node) => node.textContent?.startsWith(label));
    if (!galleryNode || !sceneNode || !nameField) return 'missing';
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return follows(galleryNode, sceneNode) && follows(sceneNode, nameField) ? 'ordered' : 'out of order';
  }, [galleryName, sceneName, nameLabel])).toBe('ordered');
}

/** A window toast carries the window's language and direction, in its copy and its controls. */
async function expectToast(screen, browser, { english, text }: { english: boolean; text: string | RegExp }) {
  const region = screen.getByRole('region', english ? 'Notifications' : 'الإشعارات');
  const toast = region.getByRole('alert').filter({ hasText: text });
  await expect(toast).toBeVisible();
  await expect(toast).toHaveAttribute('lang', english ? 'en' : 'ar');
  await expect(toast).toHaveAttribute('dir', english ? 'ltr' : 'rtl');
  await expect(toast.getByRole('button', english ? 'Dismiss notification' : 'إغلاق الإشعار')).toBeVisible();
  expect(await browser.evaluate((rtlExpected: boolean) => {
    const node = [...document.querySelectorAll('[role="alert"][lang]')].at(-1);
    return node ? getComputedStyle(node).direction === (rtlExpected ? 'rtl' : 'ltr') : false;
  }, !english)).toBe(true);
}

/** The computed direction of the innermost element in the open window that shows this message. */
async function messageDirection(browser, text: string) {
  return browser.evaluate((message: string) => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const holders = [...(dialog?.querySelectorAll('*') ?? [])].filter((node) => node.textContent?.includes(message));
    const innermost = holders.find((node) => ![...node.children].some((child) => child.textContent?.includes(message)));
    return innermost ? getComputedStyle(innermost).direction : 'missing';
  }, text);
}

/** The open lightbox's stage photo has loaded and renders at a real size. */
async function lightboxPhoto(browser) {
  return browser.evaluate(async () => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const image = [...(dialog?.querySelectorAll('img') ?? [])].find((node) => !node.closest('button'));
    if (!image) return { naturalWidth: 0, width: 0 };
    await image.decode().catch(() => undefined);
    return { naturalWidth: image.naturalWidth, width: image.getBoundingClientRect().width };
  });
}

test('the branch add window shows the scene section before any photo and its sent toast reads right to left', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await usePreferences(app, browser, 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const dialog = screen.getByRole('dialog', 'إضافة منتج جديد');
  const gallery = dialog.getByRole('region', 'صور المنتج');
  const scene = dialog.getByRole('region', 'مشهد تسويقي');
  await expect(scene).toBeVisible();
  await expect(scene.getByText('بانتظار صورة المنتج')).toBeVisible();
  await expect(scene.getByRole('button', 'توليد المشهد')).toBeDisabled();
  await expectSceneUnderGallery(browser, 'صور المنتج', 'مشهد تسويقي', 'اسم المنتج');

  await gallery.getByLabel('اختيار صور المعرض').setInputFiles(PHOTO);
  await expect(gallery.getByRole('article')).toHaveCount(1);
  await expect(scene.getByText('صورة المصدر جاهزة لتوليد المشهد')).toBeVisible();
  await expect(scene.getByRole('button', 'توليد المشهد')).toBeEnabled();
  // In-window messages follow the window direction: a scene error, stubbed because generation cannot fail on demand.
  await browser.route('**/api/staff/scene/marketing', (route) => route.fulfill({ status: 500, json: { message: 'Scene service unavailable.' } }));
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('alert')).toHaveText('تعذّر توليد المشهد التسويقي. حاول مجدداً.');
  expect(await messageDirection(browser, 'تعذّر توليد المشهد التسويقي')).toBe('rtl');
  await browser.unroute('**/api/staff/scene/marketing');

  await expect(dialog.getByRole('tab', 'الصور والمشهد')).toHaveAttribute('aria-selected', 'true');
  await dialog.getByRole('button', 'إرسال طلب الإضافة').tap();
  await expect(dialog.getByRole('tab', 'المعلومات')).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByLabel('اسم المنتج')).toBeFocused();
  await dialog.getByLabel('اسم المنتج').fill(`E2E Window State ${Date.now()}`);
  await dialog.getByLabel('المادة والمواصفات').fill('نحاس دمشقي مطروق');
  await dialog.getByLabel('السعر المقترح').fill('80');
  await dialog.getByLabel('الكمية المتاحة').fill('1');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    dialog.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(response.status).toBe(201);
  const number = (await response.json()).data.request.number as string;
  await expectToast(screen, browser, { english: false, text: `أُرسل الطلب ${number} للمراجعة` });
});

test('the English dark branch edit window shows the scene section, a loaded lightbox photo at 390 and a left-to-right toast', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = 'E2E Scene Gallery Product';
  await usePreferences(app, browser, 'en', 'dark');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'Products');
  await main.getByLabel('Search name or QR...').fill(productName);
  const row = main.getByRole('row').filter({ hasText: productName });
  const dialog = screen.getByRole('dialog', `Request Edit: ${productName}`);

  // The saved gallery fails to load: the scene section stays under it, waiting for a photo.
  await browser.route('**/api/store-manager/products/*/images', (route) => route.fulfill({ status: 500, json: { message: 'Gallery unavailable.' } }));
  await row.getByRole('button', 'Options').tap();
  await row.getByRole('menuitem', 'Request Edit').tap();
  await expect(dialog.getByRole('alert').filter({ hasText: 'Could not load the current product gallery' })).toBeVisible();
  const waitingScene = dialog.getByRole('region', 'Marketing Scene');
  await expect(waitingScene.getByText('Waiting for product photo')).toBeVisible();
  await expect(waitingScene.getByRole('button', 'Generate Scene')).toBeDisabled();
  await dialog.getByRole('button', 'Close').first().tap();
  await expect(dialog).toHaveCount(0);
  await browser.unroute('**/api/store-manager/products/*/images');

  await row.getByRole('button', 'Options').tap();
  const [snapshot] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/products/*/images'),
    row.getByRole('menuitem', 'Request Edit').tap(),
  ]);
  const productId = Number(new URL(snapshot.url).pathname.split('/').at(-2));
  const published = await publishedPhotos(browser, productId);
  const gallery = dialog.getByRole('region', 'Proposed Product Photos');
  const scene = dialog.getByRole('region', 'Marketing Scene');
  await expect(scene).toBeVisible();
  await expect(gallery.getByRole('article').first()).toBeVisible({ timeout: 10_000 });
  const saved = await gallery.getByRole('article').count();
  await expect(scene.getByText('Source photo ready for scene generation')).toBeVisible();
  await expect(scene.getByRole('button', 'Generate Scene')).toBeEnabled();
  await expectSceneUnderGallery(browser, 'Proposed Product Photos', 'Marketing Scene', 'Product Name');

  // A generated scene that was not added does not survive closing the window.
  await scene.getByRole('button', 'Generate Scene').tap();
  await expect(scene.getByRole('img', 'Proposed marketing scene preview')).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', 'Close').first().tap();
  await expect(dialog).toHaveCount(0);
  await row.getByRole('button', 'Options').tap();
  await row.getByRole('menuitem', 'Request Edit').tap();
  await expect(gallery.getByRole('article')).toHaveCount(saved, { timeout: 10_000 });
  await expect(scene.getByText('Source photo ready for scene generation')).toBeVisible();
  await expect(scene.getByRole('img', 'Proposed marketing scene preview')).toHaveCount(0);

  await browser.setViewport({ width: 390, height: 844 });
  // A saved photo comes through its stored URL; a proposed one is a local blob.
  await gallery.getByRole('button', 'Open full preview for photo 1').tap();
  const lightbox = screen.getByRole('dialog', `Photo preview: ${productName}`);
  await expect(lightbox).toBeVisible();
  expect((await lightboxPhoto(browser)).naturalWidth).toBeGreaterThan(0);
  await lightbox.getByRole('button', 'Close preview').tap();
  await expect(lightbox).toHaveCount(0);

  await gallery.getByLabel('Choose gallery images').setInputFiles(LARGE_PHOTO);
  await expect(gallery.getByRole('article')).toHaveCount(saved + 1);
  await gallery.getByRole('button', `Open full preview for photo ${saved + 1}`).tap();
  await expect(lightbox).toBeVisible();
  const proposed = await lightboxPhoto(browser);
  expect(proposed.naturalWidth).toBe(480);
  expect(proposed.width).toBeGreaterThan(200);
  await app.screenshot('branch-edit-lightbox-en-dark-390');
  await lightbox.getByRole('button', 'Close preview').tap();
  await expect(lightbox).toHaveCount(0);
  const first = gallery.getByRole('article', 'Product photo 1');
  await first.getByRole('button', 'Delete photo 1').tap();
  const confirm = first.getByRole('group', 'Confirm deleting photo 1');
  await expect(confirm).toContainText('Request removal of photo 1 on approval?');
  await expect(confirm.getByRole('button', 'Cancel')).toBeFocused();
  await expect(screen.getByRole('dialog', /Confirm deleting photo/)).toHaveCount(0);
  await confirm.getByRole('button', 'Request removal', { exact: true }).tap();
  await expect(confirm).toHaveCount(0);
  await expect(first.getByText('To Remove')).toBeVisible();
  // The saved photo stays in the request, so its delete button is disabled: focus takes «Keep Photo».
  await expect(first.getByRole('button', 'Keep Photo')).toBeFocused();
  await first.getByRole('button', 'Keep Photo').tap();
  await expect(first.getByText('To Remove')).toHaveCount(0);
  await first.getByRole('button', 'Delete photo 1').tap();
  await confirm.getByRole('button', 'Request removal', { exact: true }).tap();
  await expect(first.getByText('To Remove')).toBeVisible();
  expect(await publishedPhotos(browser, productId)).toEqual(published);
  await browser.setViewport({ width: 1280, height: 800 });

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    dialog.getByRole('button', 'Submit Edit Request').tap(),
  ]);
  expect(response.status).toBe(201);
  const number = (await response.json()).data.request.number as string;
  await expectToast(screen, browser, { english: true, text: `Request ${number} was sent for review.` });
  expect((await response.json()).data.request.proposal.gallery.entries[0].removed).toBe(true);
  expect(await publishedPhotos(browser, productId)).toEqual(published);
});

test('the online add and edit windows show the scene section and raise toasts in the window language', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The card exists while its approved scene awaits publication (ADR 0011). A storage failure cannot
  // be forced from the browser, so the direct-add response is stubbed.
  await browser.route('**/api/online-manager/product-requests/direct-add', (route) => route.fulfill({
    status: 201,
    json: { data: { request: { id: 9101, number: 'PR-9101', type: 'addition', status: 'approved', decision: 'direct_add', scene_publication_pending: true } } },
  }));

  async function addProduct(english: boolean, { pending = true } = {}) {
    await main.getByRole('button', english ? 'Add Product' : 'إضافة منتج', { exact: true }).tap();
    const dialog = screen.getByRole('dialog', english ? 'Add New Product' : 'إضافة منتج جديد');
    const galleryName = english ? 'Product Photos' : 'صور المنتج';
    const sceneName = english ? 'Marketing Scene' : 'مشهد تسويقي';
    const scene = dialog.getByRole('region', sceneName);
    await expect(scene).toBeVisible();
    await expect(scene.getByText(english ? 'Waiting for product photo' : 'بانتظار صورة المنتج')).toBeVisible();
    await expect(scene.getByRole('button', english ? 'Generate Scene' : 'توليد المشهد')).toBeDisabled();
    await expectSceneUnderGallery(browser, galleryName, sceneName, english ? 'Product Name' : 'اسم المنتج');
    await dialog.getByRole('region', galleryName).getByLabel(english ? 'Choose gallery images' : 'اختيار صور المعرض').setInputFiles(PHOTO);
    await expect(scene.getByText(english ? 'Source photo ready for scene generation' : 'صورة المصدر جاهزة لتوليد المشهد')).toBeVisible();
    if (english) {
      await expect(dialog.getByText('Added 1 photo (1/5).')).toBeVisible();
      expect(await messageDirection(browser, 'Added 1 photo (1/5).')).toBe('ltr');
      await browser.route('**/api/staff/scene/marketing', (route) => route.fulfill({ status: 500, json: { message: 'Scene service unavailable.' } }));
      await scene.getByRole('button', 'Generate Scene').tap();
      await expect(scene.getByRole('alert')).toHaveText('The marketing scene could not be generated. Try again.');
      expect(await messageDirection(browser, 'The marketing scene could not be generated.')).toBe('ltr');
      await browser.unroute('**/api/staff/scene/marketing');
    }
    await expect(dialog.getByRole('tab', english ? 'Photos & scene' : 'الصور والمشهد')).toHaveAttribute('aria-selected', 'true');
    await dialog.getByRole('tab', english ? 'Information' : 'المعلومات').tap();
    await dialog.getByLabel(english ? 'Product Name' : 'اسم المنتج').fill(`E2E Pending Toast ${Date.now()}`);
    await dialog.getByLabel(english ? 'Material & Specifications' : 'المادة والمواصفات').fill('Damascene brass');
    await dialog.getByLabel(english ? 'Suggested price' : 'السعر المقترح').fill('60');
    await dialog.getByLabel(english ? 'Available quantity' : 'الكمية المتاحة').fill('1');
    await dialog.getByRole('button', english ? 'Add & Approve Now' : 'إضافة واعتماد مباشرة').tap();
    await expectToast(screen, browser, {
      english,
      text: !pending
        ? (english ? 'The quantity was added to the Online store.' : 'أُضيفت الكمية مباشرة إلى متجر الأونلاين')
        : (english ? 'The product was added, but its marketing scene could not be published yet.' : 'أُضيف المنتج، لكن تعذّر نشر المشهد التسويقي بعد.'),
    });
    await expect(dialog).toHaveCount(0);
  }

  await usePreferences(app, browser, 'en', 'dark');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'Products');
  await addProduct(true);

  // The online «تعديل المنتج وصوره» window: live gallery, then the scene section, then the fields.
  await main.getByLabel('Search name or QR...').fill('Mosaic Mirror');
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await productRow.getByRole('button', 'Options').tap();
  await productRow.getByRole('menuitem', 'Edit Product & Photos').tap();
  const edit = screen.getByRole('dialog', 'Edit Product & Photos: Mosaic Mirror');
  const editScene = edit.getByRole('region', 'Marketing Scene');
  await expect(edit.getByRole('region', 'Manage Product Photos').getByRole('article').first()).toBeVisible({ timeout: 10_000 });
  await expect(editScene.getByText('Source photo ready for scene generation')).toBeVisible();
  await expectSceneUnderGallery(browser, 'Manage Product Photos', 'Marketing Scene', 'Product Name');
  await edit.getByRole('tab', 'Information').tap();
  await edit.getByLabel('Material & Specifications').fill('Hand-inlaid mosaic mirror');
  await edit.getByRole('button', 'Save Changes').tap();
  await expectToast(screen, browser, { english: true, text: 'The card was updated.' });

  await usePreferences(app, browser, 'ar', 'light');
  await openFromRail(screen, 'إدارة المنتجات');
  await addProduct(false);

  // The real direct add, unstubbed: its success toast in Arabic.
  await browser.unroute('**/api/online-manager/product-requests/direct-add');
  await addProduct(false, { pending: false });
});
