import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { checkPhotoConfirmation, confirmOnce, movePhoto, publishedPhotos } from '../../tests/support/savedPhoto.ts';
import { expect } from 'e2e';

// #131 mounts the approved #98 design A gallery (prototype/product-multi-images @ e13c4f18) in the
// online manager's add and «تعديل المنتج وصوره» windows. Staff order is kept as arranged; the primary
// flag is independent of position; deleting the primary promotes the first remaining photo.
const PHOTO = 'tests/fixtures/product-request.png';

type GalleryRow = { id: number; is_primary: boolean; sort_order: number; source: string; image_url: string };

async function usePreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open('/store/');
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/store/?gallery-preferences=${language}-${theme}`);
}

async function savedGallery(browser, productId: number): Promise<GalleryRow[]> {
  return browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/online-manager/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images;
  }, productId);
}

async function expectNoHorizontalScroll(browser) {
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
}

// The upload card is always the grid's final item (approved design A).
async function expectUploadCardLast(browser, galleryName: string) {
  expect(await browser.evaluate((name: string) => {
    const grid = document.querySelector(`[role="dialog"] section[aria-label="${name}"] article`)?.parentElement;
    const last = grid?.lastElementChild;
    return last?.tagName === 'DIV' && last.getAttribute('role') === 'button';
  }, galleryName)).toBe(true);
}

test('an online manager adds a new card with an ordered gallery and an independent primary', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Gallery Lantern ${Date.now()}`;

  await usePreferences(app, browser, 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const dialog = screen.getByRole('dialog', 'إضافة منتج جديد');
  const gallery = dialog.getByRole('region', 'صور المنتج');
  const card = (position: number) => gallery.getByRole('article', `صورة المنتج رقم ${position}`);
  await expect(gallery).toHaveAttribute('lang', 'ar');
  await expect(dialog.getByText('أضف صورة واحدة على الأقل لإنشاء المنتج.')).toBeVisible();
  await expect(dialog.getByText('ارفع صورة الصنف')).toHaveCount(0);

  await gallery.getByLabel('اختيار صور المعرض').setInputFiles([PHOTO, PHOTO, PHOTO]);
  await expect(gallery.getByRole('article')).toHaveCount(3);
  await expect(gallery.getByText('3 / 5', { exact: true })).toBeVisible();
  await expect(card(1).getByText('الصورة الأساسية')).toBeVisible();
  await expectUploadCardLast(browser, 'صور المنتج');

  // Setting the primary keeps every photo in place.
  await card(3).getByRole('button', 'تعيين كرئيسية').tap();
  await expect(card(3).getByText('الصورة الأساسية')).toBeVisible();
  await expect(card(1).getByRole('button', 'تعيين كرئيسية')).toBeVisible();
  await expect(card(3).getByRole('button', 'نقل الصورة 3 من 3')).toBeVisible();
  await expect(card(3)).not.toContainText('#3');

  // Deleting the primary promotes the first remaining photo.
  await card(3).getByRole('button', 'حذف الصورة 3').tap();
  await expect(gallery.getByRole('article')).toHaveCount(2);
  // The last card went, so focus takes the delete button before it.
  await expect(card(2).getByRole('button', 'حذف الصورة 2')).toBeFocused();
  await expect(card(1).getByText('الصورة الأساسية')).toBeVisible();
  await expect(gallery.getByRole('status').filter({ hasText: 'ترقية' })).toBeVisible();
  await expect(gallery.getByText('2 / 5', { exact: true })).toBeVisible();

  // Reordering moves the primary with its photo, never re-picks it by position.
  await card(2).getByRole('button', 'تعيين كرئيسية').tap();
  await movePhoto({ gallery, expect }, 2, 1);
  await expect(card(1).getByText('الصورة الأساسية')).toBeVisible();
  await movePhoto({ gallery, expect }, 1, 2);
  await expect(card(2).getByText('الصورة الأساسية')).toBeVisible();
  await expectUploadCardLast(browser, 'صور المنتج');

  await card(1).getByRole('button', /^تكبير الصورة 1:/).tap();
  await expect(screen.getByLabel('إغلاق المعاينة')).toBeVisible();
  await screen.getByLabel('إغلاق المعاينة').tap();
  await dialog.getByLabel('اسم المنتج').fill(product);
  await dialog.getByLabel('الاسم بالإنجليزية (اختياري)').fill('Pierced Brass Lantern');
  await dialog.getByLabel('الوصف بالإنجليزية (اختياري)').fill('A brass lantern pierced by hand');
  await dialog.getByLabel('المادة والمواصفات').fill('فانوس نحاسي مخرّم يدوياً');
  await dialog.getByLabel('السعر المقترح').fill('120');
  await dialog.getByLabel('الكمية المتاحة').fill('3');
  await app.screenshot('online-add-gallery-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  await expectNoHorizontalScroll(browser);
  await expectUploadCardLast(browser, 'صور المنتج');
  await app.screenshot('online-add-gallery-ar-light-390');
  await browser.setViewport({ width: 1280, height: 800 });

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/direct-add'),
    dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  const created = (await response.json()).data.request;
  expect(created.resolved_product.id).toBeGreaterThan(0);
  const english = await browser.evaluate(async (id: number) => {
    const reply = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    const row = (await reply.json()).data.products.find((product) => product.id === id);
    return [row?.name_en, row?.details_en];
  }, created.resolved_product.id);
  expect(english).toEqual(['Pierced Brass Lantern', 'A brass lantern pierced by hand']);

  const persisted = await savedGallery(browser, created.resolved_product.id);
  expect(persisted.map((image) => image.sort_order)).toEqual([0, 1]);
  expect(persisted.map((image) => image.is_primary)).toEqual([false, true]);
});

// #243: the reorder route's per-entry rules answer on `order.<index>`, which gets the gallery's own copy too.
test('the edit window explains a refused reorder entry in Arabic, never in the server text', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await usePreferences(app, browser, 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByLabel('بحث عن منتج أو رمز QR…').fill('Mosaic Mirror');
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(productRow).toBeVisible({ timeout: 10_000 });
  const productId = await browser.evaluate(async () => {
    const response = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    return (await response.json()).data.products.find((item: { name: string }) => item.name === 'Mosaic Mirror').id;
  });

  await productRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const gallery = screen.getByRole('dialog', 'تعديل المنتج وصوره: Mosaic Mirror').getByRole('region', 'إدارة صور المنتج');
  const initial = await savedGallery(browser, productId);
  await expect(gallery.getByRole('article')).toHaveCount(initial.length, { timeout: 10_000 });
  // Moving a photo needs two of them.
  if (initial.length < 2) {
    const [uploaded] = await Promise.all([
      browser.waitForResponse(`**/api/online-manager/products/${productId}/images`),
      gallery.getByLabel('اختيار صور المعرض').setInputFiles([PHOTO]),
    ]);
    expect(uploaded.status).toBeLessThan(300);
  }
  const count = Math.max(initial.length, 2);
  await expect(gallery.getByRole('article')).toHaveCount(count);

  const serverText = 'The order.0 field must be an integer.';
  const reorderRoute = `**/api/online-manager/products/${productId}/images/reorder`;
  await browser.route(reorderRoute, (route) => route.fulfill({
    status: 422,
    json: { message: serverText, errors: { 'order.0': [serverText] } },
  }));
  const [reorder] = await Promise.all([
    browser.waitForResponse(reorderRoute),
    movePhoto({ gallery, expect }, count, count - 1),
  ]);
  expect(reorder.status).toBe(422);
  // A failed save is an operation error: the app's toast says it, the window shows no alert of its own (#243, ADR 0034).
  const changed = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'تغيّر المعرض في نافذة أخرى. راجع الصور المعروضة الآن ثم حاول مجدداً.' });
  await expect(changed).toBeVisible();
  await expect(changed).not.toContainText(serverText);
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  await browser.unroute(reorderRoute);
  await expect(gallery.getByRole('status').filter({ hasText: 'تم تحديث ترتيب الصور' })).toHaveCount(0);
  await expect(gallery.getByRole('article')).toHaveCount(count);
});

test('an online manager edits a saved gallery and adds a marketing scene in English dark mode', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await usePreferences(app, browser, 'en', 'dark');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'Products');
  await app.open('/store/products?tab=catalog');
  await main.getByLabel('Search name or QR…').fill('Mosaic Mirror');
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(productRow).toBeVisible({ timeout: 10_000 });
  const productId = await browser.evaluate(async () => {
    const response = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    return (await response.json()).data.products.find((item: { name: string }) => item.name === 'Mosaic Mirror').id;
  });
  const initial = await savedGallery(browser, productId);
  expect(initial.length).toBeGreaterThan(0);
  expect(initial.length).toBeLessThanOrEqual(2);

  await productRow.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Edit Product & Photos').tap();
  const dialog = screen.getByRole('dialog', 'Edit Product & Photos: Mosaic Mirror');
  const gallery = dialog.getByRole('region', 'Manage Product Photos');
  const card = (position: number) => gallery.getByRole('article', `Product photo ${position}`);
  await expect(gallery).toHaveAttribute('lang', 'en');
  await expect(gallery.getByRole('article')).toHaveCount(initial.length, { timeout: 10_000 });

  const [uploaded] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/products/${productId}/images`),
    gallery.getByLabel('Choose gallery images').setInputFiles([PHOTO, PHOTO]),
  ]);
  expect(uploaded.status).toBeLessThan(300);
  const count = initial.length + 2;
  await expect(gallery.getByRole('article')).toHaveCount(count);
  await expect(gallery.getByText(`${count} / 5`, { exact: true })).toBeVisible();
  await expectUploadCardLast(browser, 'Manage Product Photos');

  // Set the last photo as primary: it is saved in place.
  const [primaryResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/products/${productId}/images/*/primary`),
    card(count).getByRole('button', 'Set as Primary').tap(),
  ]);
  expect(primaryResponse.status).toBe(200);
  await expect(card(count).getByText('Primary Photo')).toBeVisible();
  let persisted = await savedGallery(browser, productId);
  expect(persisted.findIndex((image) => image.is_primary)).toBe(count - 1);

  // Move it earlier: the order is saved and the primary travels with it.
  const [reorderResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/products/${productId}/images/reorder`),
    movePhoto({ gallery, expect }, count, count - 1, true),
  ]);
  expect(reorderResponse.status).toBe(200);
  await expect(card(count - 1).getByText('Primary Photo')).toBeVisible();
  persisted = await savedGallery(browser, productId);
  expect(persisted.findIndex((image) => image.is_primary)).toBe(count - 2);

  await checkPhotoConfirmation({ browser, screen, gallery, expect }, count - 1, true);
  await browser.setViewport({ width: 1280, height: 800 });
  const confirmDelete = screen.getByRole('group', `Confirm deleting photo ${count - 1}`);
  // Delete the primary: the first remaining photo by order is promoted.
  const firstId = persisted[0].id;
  const primaryId = persisted[count - 2].id;
  await card(count - 1).getByRole('button', `Delete photo ${count - 1}`).tap();
  const remaining = persisted.filter((image) => image.id !== primaryId);
  await confirmOnce({ browser, expect, popup: confirmDelete }, `/api/online-manager/products/${productId}/images/${primaryId}`, true);
  await expect(gallery.getByRole('article')).toHaveCount(count - 1);
  await expect(card(count - 1).getByRole('button', `Delete photo ${count - 1}`)).toBeFocused();
  await expect(card(1).getByText('Primary Photo')).toBeVisible();
  persisted = await savedGallery(browser, productId);
  expect(persisted).toHaveLength(count - 1);
  expect(persisted[0].id).toBe(firstId);
  expect(persisted[0].is_primary).toBe(true);
  await dialog.getByRole('button', 'Close', { exact: true }).tap();
  await productRow.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Edit Product & Photos').tap();
  await expect(gallery.getByRole('article')).toHaveCount(remaining.length);
  await expect(card(1).getByText('Primary Photo')).toBeVisible();
  expect((await savedGallery(browser, productId)).map((row) => [row.id, row.is_primary]))
    .toEqual(remaining.map((row, index) => [row.id, index === 0]));
  const expected = remaining.map((row) => row.image_url);
  expect(await publishedPhotos(browser, productId)).toEqual({ image: expected[0], images: expected });

  await app.screenshot('online-edit-gallery-en-dark-1280');
  await browser.setViewport({ width: 390, height: 844 });
  await expectNoHorizontalScroll(browser);
  await app.screenshot('online-edit-gallery-en-dark-390');
  await browser.setViewport({ width: 1280, height: 800 });

  // «مشهد تسويقي»: generate a preview, then add it only with the explicit gallery button.
  const scene = dialog.getByRole('region', 'Marketing Scene');
  await expect(scene.getByText('Made from the primary photo.')).toBeVisible();
  const [generated] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing'),
    scene.getByRole('button', 'Generate Scene').tap(),
  ]);
  expect(generated.status).toBe(200);
  const draftId = (await generated.json()).id;
  await expect(scene.getByRole('img', 'Proposed marketing scene preview')).toBeVisible({ timeout: 10_000 });
  expect(await savedGallery(browser, productId)).toHaveLength(count - 1);
  await scene.getByRole('button', 'Zoom proposed scene').tap();
  await expect(screen.getByLabel('Close preview')).toBeVisible();
  await screen.getByLabel('Close preview').tap();

  const [saved] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${draftId}/save`),
    scene.getByRole('button', 'Add to gallery').tap(),
  ]);
  expect(saved.status).toBe(200);
  await expect(scene.getByRole('button', 'Added to gallery')).toBeDisabled();
  await expect(gallery.getByRole('article')).toHaveCount(count, { timeout: 10_000 });
  await expect(card(count).getByText('Marketing Scene')).toBeVisible();
  await expect(card(1).getByText('Primary Photo')).toBeVisible();
  persisted = await savedGallery(browser, productId);
  expect(persisted[count - 1].source).toBe('marketing_scene');
  expect(persisted[count - 1].is_primary).toBe(false);
  expect(persisted[0].is_primary).toBe(true);
  await app.screenshot('online-edit-scene-en-dark-1280');

  // #243 (16.16): once the scene's photo is deleted from the gallery, the scene no longer says
  // «Added to gallery», but it stays stored and viewable and can be added again.
  await card(count).getByRole('button', `Delete photo ${count}`).tap();
  await screen.getByRole('group', `Confirm deleting photo ${count}`).getByRole('button', 'Delete').tap();
  await expect(gallery.getByRole('article')).toHaveCount(count - 1, { timeout: 10_000 });
  await expect(card(count - 1).getByRole('button', `Delete photo ${count - 1}`)).toBeFocused();
  expect((await savedGallery(browser, productId)).map((image) => image.source)).not.toContain('marketing_scene');
  await expect(scene.getByRole('button', 'Added to gallery')).toHaveCount(0);
  await expect(scene.getByRole('img', 'Proposed marketing scene preview')).toBeVisible();
  // The stored scene still answers, fetched past the browser's image cache.
  const previewStatus = await browser.evaluate(async () => {
    const image = [...document.querySelectorAll('[role="dialog"] img')].find((node) => node.getAttribute('alt') === 'Proposed marketing scene preview');
    if (!image?.getAttribute('src')) return 'missing';
    return (await fetch((image as HTMLImageElement).src, { cache: 'no-store', credentials: 'include' })).status;
  });
  expect(previewStatus).toBe(200);
  const [readded] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${draftId}/save`),
    scene.getByRole('button', 'Add to gallery').tap(),
  ]);
  expect(readded.status).toBe(200);
  await expect(scene.getByRole('button', 'Added to gallery')).toBeDisabled();
  await expect(gallery.getByRole('article')).toHaveCount(count, { timeout: 10_000 });
  expect((await savedGallery(browser, productId)).map((image) => image.source)).toContain('marketing_scene');

  // The read-only details gallery shows the saved photos, primary first.
  await dialog.getByRole('button', 'Close').tap();
  await expect(dialog).toHaveCount(0);
  await productRow.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'View Product').tap();
  const details = screen.getByRole('dialog', 'Mosaic Mirror');
  await expect(details.getByLabel('Product photo gallery').getByRole('button')).toHaveCount(count);
});
