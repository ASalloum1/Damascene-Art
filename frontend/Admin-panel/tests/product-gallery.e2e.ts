import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from '@e2e-dev/web';
import { checkPhotoConfirmation, confirmOnce, movePhoto, publishedPhotos } from '../../tests/support/savedPhoto.ts';
import { credentials, expect } from 'e2e';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';
import { directAdd, openEditWindow } from './support/productWindows';
import { signInStaff, staffXsrfToken } from './support/staffSignIn';

// Spec #131: the approved #98 gallery (design A, `prototype/product-multi-images` @ e13c4f18) in the Admin
// direct-add window and the «تعديل المنتج وصوره» window. Staff order is kept as arranged and the primary is
// independent of position; deleting the primary promotes the first remaining photo; the upload card is last.
const FIXTURE = 'tests/fixtures/gallery-landscape.png';
const SCENE_PAGE_FIXTURE = 'tests/fixtures/product-request.png';
// The theme the scene steps choose, by the names the scene service gives it.
const THEME = sceneTheme('old_damascus_wall');
const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

type GalleryRow = { id: number; is_primary: boolean; source: string; image_url: string; sort_order: number };

async function setPreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark', marker: string) {
  await app.open(`/?gallery-preferences=${marker}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/?gallery-preferences=${marker}`);
}

async function readGallery(browser, productId: number): Promise<{ images: GalleryRow[]; mirror: string | null }> {
  return browser.evaluate(async (id: number) => {
    const [galleryResponse, productResponse] = await Promise.all([
      fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } }),
      fetch(`/api/admin/products/${id}`, { headers: { Accept: 'application/json' } }),
    ]);
    return {
      images: (await galleryResponse.json()).data.images,
      mirror: (await productResponse.json()).data.product.image,
    };
  }, productId);
}

async function primaryByOrder(browser, productId: number) {
  return (await readGallery(browser, productId)).images.map((image) => [image.id, image.is_primary]);
}

/** The upload card is the grid's final item, after every photo card. */
async function uploadCardIsLast(browser, regionName: string) {
  return browser.evaluate((name: string) => {
    const region = [...document.querySelectorAll('section[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    const grid = region?.querySelector('article')?.parentElement;
    const last = grid?.lastElementChild;
    return Boolean(last && last.tagName !== 'ARTICLE' && last.getAttribute('role') === 'button');
  }, regionName);
}

/** Lets the window's open animation finish and scrolls a region to the top before an evidence screenshot. */
async function settleOn(browser, regionName: string) {
  await browser.evaluate(async (name: string) => {
    const region = [...document.querySelectorAll('section[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    region?.scrollIntoView({ block: 'start' });
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  }, regionName);
}

/** Scrolls the open window back to its top (header, then the gallery and its heading) before an evidence screenshot. */
async function settleAtTop(browser) {
  await browser.evaluate(async () => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    for (const node of [dialog, ...(dialog?.querySelectorAll('*') ?? [])]) {
      if (node && node.scrollHeight > node.clientHeight + 1) node.scrollTop = 0;
    }
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  });
}

/** Brings the «مشهد تسويقي» section (named by its heading) into view before an evidence screenshot. */
async function settleOnScene(browser, sceneName: string) {
  await browser.evaluate(async (name: string) => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const scene = [...(dialog?.querySelectorAll('section[aria-labelledby]') ?? [])]
      .find((node) => document.getElementById(node.getAttribute('aria-labelledby') ?? '')?.textContent === name);
    scene?.scrollIntoView({ block: 'end' });
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  }, sceneName);
}

/** Brings one gallery card into view before an evidence screenshot, so the shot shows the scene inside the gallery. */
async function settleOnCard(browser, cardName: string) {
  await browser.evaluate(async (name: string) => {
    const card = [...document.querySelectorAll('article[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    card?.scrollIntoView({ block: 'center' });
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  }, cardName);
}

/** The open lightbox shows the full photo at a real size, not just its thumbnails. */
async function lightboxImageWidth(browser) {
  return browser.evaluate(async () => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const image = [...(dialog?.querySelectorAll('img') ?? [])].find((node) => !node.closest('button'));
    await new Promise((resolve) => { setTimeout(resolve, 450); });
    await image?.decode().catch(() => undefined);
    return image ? image.getBoundingClientRect().width : 0;
  });
}

async function noHorizontalScroll(browser) {
  return browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return document.documentElement.scrollWidth <= document.documentElement.clientWidth
      && (!dialog || dialog.scrollWidth <= dialog.clientWidth + 1);
  });
}

async function checkSceneOutage(browser, scene) {
  const url = '**/api/staff/scene/marketing';
  await browser.route(url, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.down' } }));
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.')).toBeVisible();
  await browser.unroute(url);
}

test('an admin adds a card with an ordered gallery and manages its photos and scene in the edit window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Gallery ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'arabic-light');

  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  const upload = draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار');

  // The 1-photo minimum is enforced before anything is sent.
  await intake.getByLabel('اسم المنتج').fill(productName);
  await intake.getByLabel('السعر المعتمد').fill('145');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس دمشقي');
  await intake.getByLabel('الكمية المتاحة').fill('4');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  await intake.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(intake.getByRole('alert')).toContainText('أضف صورة واحدة على الأقل');

  await upload.setInputFiles([FIXTURE, FIXTURE, FIXTURE]);
  await expect(draft.getByRole('article')).toHaveCount(3);
  await expect(draft).toContainText('3 / 5');
  expect(await uploadCardIsLast(browser, 'صور المنتج')).toBe(true);
  await expect(draft.getByRole('article', 'صورة المنتج رقم 1')).toContainText('رئيسية');

  // Set photo 2 as primary: it stays second. Then move photo 3 earlier: the primary moves to position 3.
  await draft.getByRole('article', 'صورة المنتج رقم 2').getByRole('button', 'تعيين كرئيسية').tap();
  await expect(draft.getByRole('article', 'صورة المنتج رقم 2')).toContainText('الصورة الأساسية');
  await expect(draft.getByRole('article', 'صورة المنتج رقم 1')).not.toContainText('الصورة الأساسية');
  await movePhoto({ gallery: draft, expect }, 3, 2);
  await expect(draft.getByRole('article', 'صورة المنتج رقم 3')).toContainText('الصورة الأساسية');

  // Lightbox from a card.
  await draft.getByRole('button', 'معاينة مكبّرة للصورة 1').tap();
  const lightbox = screen.getByRole('dialog', `معاينة صور: ${productName}`);
  await expect(lightbox).toBeVisible();
  expect(await lightboxImageWidth(browser)).toBeGreaterThan(200);
  await lightbox.getByRole('button', 'الصورة التالية').tap();
  await lightbox.getByRole('button', 'إغلاق المعاينة').tap();
  await expect(lightbox).toHaveCount(0);
  expect(ARABIC_INDIC_DIGITS.test(await draft.textContent() ?? '')).toBe(false);
  await settleOn(browser, 'صور المنتج');
  await app.screenshot('direct-add-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleOn(browser, 'صور المنتج');
  await app.screenshot('direct-add-ar-light-390');
  await browser.setViewport({ width: 1280, height: 900 });

  await checkSceneOutage(browser, intake.getByRole('region', 'مشهد تسويقي'));
  const [createResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add'),
    intake.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(createResponse.status).toBe(201);
  const productId = (await createResponse.json()).data.request.resolved_product.id as number;
  const created = await readGallery(browser, productId);
  expect(created.images).toHaveLength(3);
  expect(created.images.map((image) => image.is_primary)).toEqual([false, false, true]);
  expect(created.mirror).toBe(created.images[2].image_url);
  const [first, second, third] = created.images.map((image) => image.id);

  // The «تعديل المنتج وصوره» window edits the saved gallery at once.
  await app.open('/products?tab=catalog');
  const row = () => main.getByRole('row').filter({ hasText: productName });
  await expect(row()).toBeVisible({ timeout: 10_000 });
  await row().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const edit = screen.getByRole('dialog', `تعديل المنتج وصوره: ${productName}`);
  const gallery = edit.getByRole('region', 'إدارة صور المنتج');
  await expect(gallery.getByRole('article')).toHaveCount(3, { timeout: 10_000 });
  await expect(gallery).toHaveAttribute('lang', 'ar');
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 3')).toContainText('الصورة الأساسية');
  expect(await uploadCardIsLast(browser, 'إدارة صور المنتج')).toBe(true);
  await settleOn(browser, 'إدارة صور المنتج');
  await app.screenshot('edit-card-ar-light-1280');

  await gallery.getByRole('article', 'صورة المنتج رقم 1').getByRole('button', 'تعيين كرئيسية').tap();
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[first, true], [second, false], [third, false]]);
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 1')).toContainText('الصورة الأساسية');

  // The position menu works from the keyboard (RTL arrows) and returns focus to the photo's handle.
  const positions = gallery.getByRole('menu', 'انقل إلى المكان');
  const position = (place: number) => positions.getByRole('menuitemradio', String(place));
  await gallery.getByRole('button', 'نقل الصورة 1 من 3').tap();
  await expect(position(1)).toBeFocused();
  for (const [key, place] of [['ArrowLeft', 2], ['ArrowRight', 1], ['ArrowRight', 3], ['ArrowDown', 1], ['ArrowUp', 3], ['Home', 1], ['End', 3]] as const) {
    await browser.keyboard.press(key);
    await expect(position(place)).toBeFocused();
  }
  await browser.keyboard.press('Escape');
  await expect(positions).toHaveCount(0);
  await expect(edit).toBeVisible();
  await expect(gallery.getByRole('button', 'نقل الصورة 1 من 3')).toBeFocused();
  await browser.keyboard.press('Enter');
  await expect(position(1)).toBeFocused();
  await browser.keyboard.press('End');
  await browser.keyboard.press('Enter');
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[second, false], [third, false], [first, true]]);
  await expect(gallery.getByRole('button', 'نقل الصورة 3 من 3')).toBeFocused();
  await browser.keyboard.press('Enter');
  await browser.keyboard.press('Home');
  await browser.keyboard.press('Enter');
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[first, true], [second, false], [third, false]]);
  await expect(gallery.getByRole('button', 'نقل الصورة 1 من 3')).toBeFocused();

  await movePhoto({ gallery, expect }, 1, 2);
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[second, false], [first, true], [third, false]]);
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 2')).toContainText('الصورة الأساسية');

  await checkPhotoConfirmation({ browser, screen, gallery, expect }, 2, false);
  await browser.setViewport({ width: 1280, height: 900 });
  const confirmDelete = screen.getByRole('group', 'تأكيد حذف الصورة 2');
  // Deleting the primary promotes the first remaining photo by order.
  await gallery.getByRole('button', 'حذف الصورة 2').tap();
  await confirmOnce({ browser, expect, popup: confirmDelete }, `/api/admin/products/${productId}/images/${first}`, false);
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  // Focus moves to the delete button of the photo that took the deleted one's place.
  await expect(gallery.getByRole('button', 'حذف الصورة 2')).toBeFocused();
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[second, true], [third, false]]);
  const promoted = await readGallery(browser, productId);
  expect(promoted.mirror).toBe(promoted.images[0].image_url);
  const expected = [created.images[1].image_url, created.images[2].image_url];
  expect(await publishedPhotos(browser, productId)).toEqual({ image: expected[0], images: expected });
  await edit.getByRole('button', 'إغلاق', { exact: true }).tap();
  await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 1')).toContainText('الصورة الأساسية');
  expect(await primaryByOrder(browser, productId)).toEqual([[second, true], [third, false]]);

  // «مشهد تسويقي»: generate, preview, then add explicitly; the primary does not change.
  const scene = edit.getByRole('region', 'مشهد تسويقي');
  await checkSceneOutage(browser, scene);
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible({ timeout: 15_000 });
  expect((await readGallery(browser, productId)).images).toHaveLength(2);
  // ADR 0011: the first save is approved but its copy to the gallery fails (stubbed: a storage failure
  // cannot be forced from the browser). The window keeps the scene and retries the same draft once.
  await browser.route('**/api/staff/scene/marketing/*/save', (route) => route.fulfill({
    status: 503,
    json: { ok: false, publication_pending: true, error_code: 'scene.publication_pending', message: 'اعتُمد المشهد، لكن تعذّر نشره في معرض المنتج الآن. أعد محاولة النشر بعد قليل.' },
  }));
  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(scene.getByRole('alert')).toContainText('اعتُمد المشهد، لكنه ينتظر النشر في المعرض. بقيت صورته محفوظة: أكمل النشر.');
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await settleOnScene(browser, 'مشهد تسويقي');
  await app.screenshot('edit-card-scene-publication-pending-ar-light-1280');
  await browser.unroute('**/api/staff/scene/marketing/*/save');
  await scene.getByRole('button', 'إكمال نشر المشهد').tap();
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toBeDisabled({ timeout: 10_000 });
  await expect(gallery.getByRole('article')).toHaveCount(3, { timeout: 10_000 });
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 3')).toContainText('مشهد تسويقي');
  const withScene = await readGallery(browser, productId);
  expect(withScene.images.map((image) => [image.id === second, image.is_primary, image.source])).toEqual([
    [true, true, 'uploaded'],
    [false, false, 'uploaded'],
    [false, false, 'marketing_scene'],
  ]);
  expect(withScene.mirror).toBe(withScene.images[0].image_url);
  expect(ARABIC_INDIC_DIGITS.test(await edit.textContent() ?? '')).toBe(false);
  await settleOnScene(browser, 'مشهد تسويقي');
  await app.screenshot('edit-card-scene-ar-light-1280');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(gallery).toBeVisible();
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleOn(browser, 'إدارة صور المنتج');
  await app.screenshot('edit-card-ar-light-390');

  // The details window shows the saved gallery read-only, the primary first.
  await browser.setViewport({ width: 1280, height: 900 });
  await edit.getByRole('button', 'إغلاق').first().tap();
  await expect(edit).toHaveCount(0);
  await row().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض المنتج').tap();
  const details = screen.getByRole('dialog', productName);
  await expect(details.getByRole('button', 'تكبير صورة المنتج')).toContainText('الأساسية', { timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.querySelectorAll('[aria-label="معرض صور المنتج"] button').length)).toBe(3);
  await browser.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 450); }));
  await app.screenshot('details-ar-light-1280');
});

test('a concurrent primary change is reflected in the saved photo deletion status', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Primary Change ${Date.now()}`;
  await setPreferences(app, browser, 'ar', 'light', 'changed-primary');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  const productId = await directAdd({ browser, screen, main }, productName, [FIXTURE, FIXTURE, FIXTURE]);
  const gallery = await openEditWindow({ screen, main }, productName);
  await gallery.getByRole('button', 'حذف الصورة 1').tap();
  const [first, , third] = (await readGallery(browser, productId)).images;
  const path = `/api/admin/products/${productId}/images`;
  expect(await browser.evaluate(async ([url, token]: string[]) => (await fetch(url, {
    method: 'POST', headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token },
  })).status, [`${path}/${third.id}/primary`, await staffXsrfToken(browser)])).toBe(200);
  const popup = screen.getByRole('group', 'تأكيد حذف الصورة 1');
  await popup.getByRole('button', 'حذف').tap();
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 2')).toContainText('الصورة الأساسية');
  await expect(gallery.getByRole('status').filter({ hasText: 'صورة 2' })).toBeVisible();
  expect((await readGallery(browser, productId)).images.some((image) => image.id === first.id)).toBe(false);
});

// #230: every message of the gallery routes reaches staff in their language, not as the server's English.
test('the edit window says in Arabic that the last photo stays when another window deleted the others', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Last Photo ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'last-photo');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const productId = await directAdd({ browser, screen, main }, productName, [FIXTURE, FIXTURE, FIXTURE]);
  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(3, { timeout: 10_000 });
  const [first, second, third] = (await readGallery(browser, productId)).images;
  async function deleteElsewhere(imageId: number) {
    const status = await browser.evaluate(async ([url, token]: string[]) => {
      const other = window.open('about:blank');
      if (!other) throw new Error('Second window did not open');
      try {
        return (await other.fetch(new URL(url, location.origin), {
          method: 'DELETE', headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token },
        })).status;
      } finally {
        other.close();
      }
    }, [`/api/admin/products/${productId}/images/${imageId}`, await staffXsrfToken(browser)]);
    expect(status).toBe(200);
  }

  // A refused deletion keeps the photo, and focus returns to that card's delete button.
  const lockedRoute = `**/api/admin/products/${productId}/images/*`;
  await browser.route(lockedRoute, (route) => route.request.method === 'DELETE'
    ? route.fulfill({ status: 409, json: { message: 'The gallery is busy.' } })
    : route.continue());
  await gallery.getByRole('button', 'حذف الصورة 2').tap();
  const [locked] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}/images/${second.id}`),
    screen.getByRole('group', 'تأكيد حذف الصورة 2').getByRole('button', 'حذف').tap(),
  ]);
  expect(locked.status).toBe(409);
  await expect(gallery.getByRole('article')).toHaveCount(3);
  await expect(gallery.getByRole('button', 'حذف الصورة 2')).toBeFocused();
  await browser.unroute(lockedRoute);

  // The chosen photo disappeared while the question was open.
  await gallery.getByRole('button', 'حذف الصورة 3').tap();
  await deleteElsewhere(third.id);
  const [missing] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}/images/${third.id}`),
    screen.getByRole('group', 'تأكيد حذف الصورة 3').getByRole('button', 'حذف').tap(),
  ]);
  expect(missing.status).toBe(404);
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'تغيّر المعرض في نافذة أخرى' })).toBeVisible();
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await expect(gallery.getByRole('status').filter({ hasText: /تمت إزالة|تم حذف/ })).toHaveCount(0);
  // The refused card is gone, so focus takes the delete button now in its place (the last one).
  await expect(gallery.getByRole('button', 'حذف الصورة 2')).toBeFocused();

  // The chosen primary became the only remaining photo.
  await gallery.getByRole('button', 'حذف الصورة 1').tap();
  await deleteElsewhere(second.id);
  const [deletion] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}/images/*`),
    screen.getByRole('group', 'تأكيد حذف الصورة 1').getByRole('button', 'حذف').tap(),
  ]);
  expect(deletion.status).toBe(422);
  expect((await deletion.json()).errors.image).toEqual(['A product must keep at least one image.']);
  // A failed save is an operation error: the app's toast says it, the window shows no alert of its own (#243, ADR 0034).
  const refusal = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'لا يمكن حذف الصورة الوحيدة المتبقية: يجب أن يحتفظ كل منتج بصورة واحدة على الأقل.' });
  await expect(refusal).toBeVisible();
  await expect(refusal).not.toContainText('A product must keep');
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  // The window reloads the saved gallery: the one photo the server kept.
  await expect(gallery.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  await expect(gallery.getByRole('button', 'لا يمكن حذف الصورة الوحيدة')).toBeDisabled();
  // The only photo's delete button is disabled, so focus takes the nearest enabled control.
  await expect(gallery.getByRole('button', 'معاينة مكبّرة للصورة 1')).toBeFocused();
  await expect(gallery.getByRole('status').filter({ hasText: /تمت إزالة|تم حذف/ })).toHaveCount(0);
  expect(await primaryByOrder(browser, productId)).toEqual([[first.id, true]]);
  expect(await publishedPhotos(browser, productId)).toEqual({ image: first.image_url, images: [first.image_url] });
});

// #243: the reorder route's per-entry rules answer on `order.<index>`, which gets the gallery's own copy too.
test('the edit window explains a refused reorder entry in Arabic, never in the server text', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Reorder Entry ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'reorder-entry');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const productId = await directAdd({ browser, screen, main }, productName, [FIXTURE, FIXTURE]);
  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });

  const serverText = 'The order.0 field must be an integer.';
  const reorderRoute = `**/api/admin/products/${productId}/images/reorder`;
  await browser.route(reorderRoute, (route) => route.fulfill({
    status: 422,
    json: { message: serverText, errors: { 'order.0': [serverText] } },
  }));
  const [reorder] = await Promise.all([
    browser.waitForResponse(reorderRoute),
    movePhoto({ gallery, expect }, 2, 1),
  ]);
  expect(reorder.status).toBe(422);
  const changed = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'تغيّر المعرض في نافذة أخرى. راجع الصور المعروضة الآن ثم حاول مجدداً.' });
  await expect(changed).toBeVisible();
  await expect(changed).not.toContainText(serverText);
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  await browser.unroute(reorderRoute);
  await expect(gallery.getByRole('status').filter({ hasText: 'تم تحديث ترتيب الصور' })).toHaveCount(0);
  // The window reloads the saved gallery, which kept its order.
  await expect(gallery.getByRole('article')).toHaveCount(2);
});

test('the gallery windows work in English dark at 390×844', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Gallery EN ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark', 'english-dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');

  await screen.getByRole('navigation').getByRole('link', 'Products').tap();
  await main.getByRole('button', 'Add Product', { exact: true }).tap();
  await browser.setViewport({ width: 390, height: 844 });
  const intake = screen.getByRole('dialog', 'Add New Product');
  const draft = intake.getByRole('region', 'Product Photos');
  await expect(draft).toHaveAttribute('dir', 'ltr');
  await draft.getByRole('button', 'Upload product photos by dragging or clicking').setInputFiles([FIXTURE, FIXTURE]);
  await expect(draft.getByRole('article')).toHaveCount(2);
  await expect(draft).toContainText('2 / 5');
  expect(await uploadCardIsLast(browser, 'Product Photos')).toBe(true);
  await draft.getByRole('article', 'Product photo 2').getByRole('button', 'Set as Primary').tap();
  await expect(draft.getByRole('article', 'Product photo 2')).toContainText('Primary Photo');
  await intake.getByRole('tab', 'Information').tap();
  await intake.getByLabel('Product Name').fill(productName);
  await intake.getByLabel('Approved price').fill('90');
  await intake.getByLabel('Material & Specifications').fill('Damascene brass');
  await intake.getByLabel('Available quantity').fill('2');
  expect(await noHorizontalScroll(browser)).toBe(true);
  await intake.getByRole('tab', 'Photos & scene').tap();
  await settleOn(browser, 'Product Photos');
  await app.screenshot('direct-add-en-dark-390');
  await browser.setViewport({ width: 1280, height: 900 });
  await settleOn(browser, 'Product Photos');
  await app.screenshot('direct-add-en-dark-1280');

  const [createResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add'),
    intake.getByRole('button', 'Add & Approve Now').tap(),
  ]);
  expect(createResponse.status).toBe(201);
  const productId = (await createResponse.json()).data.request.resolved_product.id as number;
  const created = await readGallery(browser, productId);
  expect(created.images.map((image) => image.is_primary)).toEqual([false, true]);

  await browser.setViewport({ width: 1280, height: 900 });
  const row = () => main.getByRole('row').filter({ hasText: productName });
  await expect(row()).toBeVisible({ timeout: 10_000 });
  await row().getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Edit Product & Photos').tap();
  const edit = screen.getByRole('dialog', `Edit Product & Photos: ${productName}`);
  const gallery = edit.getByRole('region', 'Manage Product Photos');
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await settleOn(browser, 'Manage Product Photos');
  await app.screenshot('edit-card-en-dark-1280');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(gallery).toHaveAttribute('lang', 'en');
  await expect(gallery.getByRole('article', 'Product photo 2')).toContainText('Primary Photo');
  await expect(edit.getByRole('region', 'Marketing Scene')).toBeVisible();
  expect(await noHorizontalScroll(browser)).toBe(true);
  expect(ARABIC_INDIC_DIGITS.test(await edit.textContent() ?? '')).toBe(false);
  await settleOn(browser, 'Manage Product Photos');
  await app.screenshot('edit-card-en-dark-390');

  await gallery.getByRole('button', 'Open full preview for photo 2').tap();
  const lightbox = screen.getByRole('dialog', `Photo preview: ${productName}`);
  await expect(lightbox).toBeVisible();
  expect(await lightboxImageWidth(browser)).toBeGreaterThan(200);
  await app.screenshot('lightbox-en-dark-390');
  await lightbox.getByRole('button', 'Close preview').tap();
  await expect(lightbox).toHaveCount(0);
});

test('an admin explicitly adds a generated scene without promoting it to primary', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'scene-arabic-light');

  const product = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/products', { headers: { Accept: 'application/json' } });
    const products = (await response.json()).data.products;
    const product = products.find((item: { name: string }) => item.name === 'E2E Scene Gallery Product');
    if (!product) throw new Error('The E2E scene gallery fixture is missing.');
    const galleryResponse = await fetch(`/api/admin/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { product, gallery: (await galleryResponse.json()).data.images };
  });
  expect(product.gallery).toHaveLength(1);
  expect(product.gallery[0].is_primary).toBe(true);

  // #345: the product comes from the catalog window, and a photo uploaded from `+` is the scene's
  // source only. The scene comes from the scene-generation stand-in.
  await screen.getByRole('navigation').getByRole('link', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'توليد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'اختيار من الكتالوج').tap();
  const catalog = screen.getByRole('dialog', 'اختيار صورة من الكتالوج');
  await catalog.getByLabel('البحث في الكتالوج').fill('E2E Scene Gallery Product');
  await catalog.getByRole('option', /E2E Scene Gallery Product/).tap();
  const strip = main.getByRole('group', 'صور المنتج المختار');
  await expect(main.getByText('1/5 صور')).toBeVisible({ timeout: 10_000 });
  await strip.getByRole('button', 'رفع صورة جديدة للتوليد فقط').setInputFiles(SCENE_PAGE_FIXTURE);
  await expect(strip.getByRole('button', 'صورة مرفوعة للتوليد فقط')).toHaveAttribute('aria-pressed', 'true');
  const theme = main.getByRole('radio', new RegExp(THEME.name_ar));
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-checked', 'true');
  const [generated] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing', { timeout: 60_000 }),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generated.status).toBe(200);
  const draftId = (await generated.json()).id;
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });

  const beforeExplicitAdd = await readGallery(browser, product.product.id);
  expect(beforeExplicitAdd.images).toHaveLength(1);
  expect(beforeExplicitAdd.images[0].id).toBe(product.gallery[0].id);

  const [saveResponse] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${draftId}/save`),
    main.getByRole('button', 'حفظ في معرض المنتج').tap(),
  ]);
  expect(saveResponse.status).toBe(200);
  await expect(screen.getByRole('region', 'الإشعارات')).toContainText('تم حفظ المشهد في معرض المنتج');
  await expect(main.getByText('تم الحفظ في المعرض', { exact: true })).toBeVisible();
  await expect(main.getByText('2/5 صور')).toBeVisible({ timeout: 10_000 });

  // One photo more, the generated scene: the uploaded source never enters the gallery.
  const persisted = await readGallery(browser, product.product.id);
  expect(persisted.images).toHaveLength(2);
  expect(persisted.images[0].id).toBe(product.gallery[0].id);
  expect(persisted.images[0].is_primary).toBe(true);
  expect(persisted.images[1].source).toBe('marketing_scene');
  expect(persisted.images[1].is_primary).toBe(false);
  expect(persisted.mirror).toBe(product.gallery[0].image_url);
});

// #243 (16.16): once its photo is deleted from the gallery, the scene no longer says «مضافة إلى المعرض»,
// but the generated scene stays stored and viewable, and can be added to the gallery again.
test('#243 a scene photo deleted from the gallery stops showing as added and can be added again', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Scene Removed ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'scene-removed');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const productId = await directAdd({ browser, screen, main }, productName, [FIXTURE]);
  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  const scene = screen.getByRole('dialog', `تعديل المنتج وصوره: ${productName}`).getByRole('region', 'مشهد تسويقي');

  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible({ timeout: 15_000 });
  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toBeDisabled({ timeout: 10_000 });
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 2')).toContainText('مشهد تسويقي');

  await gallery.getByRole('button', 'حذف الصورة 2').tap();
  await screen.getByRole('group', 'تأكيد حذف الصورة 2').getByRole('button', 'حذف').tap();
  await expect(gallery.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  expect((await readGallery(browser, productId)).images.map((image) => image.source)).toEqual(['uploaded']);
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toHaveCount(0);
  const preview = scene.getByRole('img', 'معاينة المشهد التسويقي المقترح');
  await expect(preview).toBeVisible();
  // The stored scene still answers, fetched past the browser's image cache.
  const previewStatus = await browser.evaluate(async () => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const image = [...(dialog?.querySelectorAll('img') ?? [])].find((node) => node.getAttribute('alt') === 'معاينة المشهد التسويقي المقترح');
    if (!image?.src) return 'missing';
    return (await fetch(image.src, { cache: 'no-store', credentials: 'include' })).status;
  });
  expect(previewStatus).toBe(200);

  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toBeDisabled({ timeout: 10_000 });
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  expect((await readGallery(browser, productId)).images.map((image) => image.source)).toEqual(['uploaded', 'marketing_scene']);
});

const PENDING_SAVE = {
  status: 503,
  json: { ok: false, publication_pending: true, error_code: 'scene.publication_pending', message: 'اعتُمد المشهد، لكن تعذّر نشره في معرض المنتج الآن. أعد محاولة النشر بعد قليل.' },
};

async function findCatalogProduct(browser, name: string) {
  return browser.evaluate(async (productName: string) => {
    const response = await fetch('/api/admin/products', { headers: { Accept: 'application/json' } });
    const product = (await response.json()).data.products.find((item: { name: string }) => item.name === productName);
    if (!product) throw new Error(`The catalog product ${productName} is missing.`);
    return product as { id: number; name: string };
  }, name);
}

test('the scene page names the category, generates through the service and retries a pending publication once', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'scene-page-pending-ar');
  const product = await findCatalogProduct(browser, 'Ceramic Vase');
  const before = await readGallery(browser, product.id);

  // #345: the catalog window names each product's code and category, and a photo uploaded from `+`
  // is the source; the scene comes from the scene-generation stand-in.
  await screen.getByRole('navigation').getByRole('link', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'توليد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'اختيار من الكتالوج').tap();
  const catalog = screen.getByRole('dialog', 'اختيار صورة من الكتالوج');
  await catalog.getByLabel('البحث في الكتالوج').fill('Ceramic Vase');
  const option = catalog.getByRole('option', /Ceramic Vase/);
  await expect(option).toContainText(`DA-${String(product.id).padStart(3, '0')} · إكسسوارات منزلية`);
  await expect(catalog.getByRole('listbox')).not.toContainText('[object Object]');
  await option.tap();
  if (before.images.length > 1) await catalog.getByRole('listbox', 'Ceramic Vase').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  await main.getByRole('group', 'صور المنتج المختار').getByRole('button', 'رفع صورة جديدة للتوليد فقط').setInputFiles(SCENE_PAGE_FIXTURE);
  const theme = main.getByRole('radio', new RegExp(THEME.name_ar));
  await theme.tap();
  // Path A through the backend and the scene-service stand-in (no browser stub).
  const [generated] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing'),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generated.status).toBe(200);
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });

  await browser.route('**/api/staff/scene/marketing/*/save', (route) => route.fulfill(PENDING_SAVE));
  await main.getByRole('button', 'حفظ في معرض المنتج').tap();
  const pending = main.getByRole('alert').filter({ hasText: 'ينتظر النشر' });
  await expect(pending).toContainText('اعتُمد المشهد، لكنه ينتظر النشر في معرض المنتج. بقيت صورته محفوظة للمحاولة مجدداً.');
  await expect(main.getByRole('button', 'حفظ في معرض المنتج')).toHaveCount(0);
  expect((await readGallery(browser, product.id)).images).toHaveLength(before.images.length);
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  await app.screenshot('scene-page-publication-pending-ar-light-1280');

  await browser.unroute('**/api/staff/scene/marketing/*/save');
  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing/*/save'),
    main.getByRole('button', 'إكمال نشر المشهد').tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect(screen.getByRole('region', 'الإشعارات')).toContainText('تم حفظ المشهد في معرض المنتج');
  await expect(main.getByText('تم الحفظ في المعرض', { exact: true })).toBeVisible();

  const after = await readGallery(browser, product.id);
  const scenes = after.images.filter((image) => image.source === 'marketing_scene');
  expect(after.images).toHaveLength(Math.max(before.images.length, 1) + 1);
  expect(scenes).toHaveLength(1);
  expect(scenes[0].is_primary).toBe(false);
  expect(after.images.filter((image) => image.is_primary)).toHaveLength(1);
});

test('the scene page works in English dark at 390×844 with a pending publication', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark', 'scene-page-en-dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  await screen.getByRole('navigation').getByRole('link', 'Marketing Scene').tap();
  await expect(main.getByRole('heading', 'Marketing Scene', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await main.getByRole('button', 'Choose from Catalog').tap();
  const catalog = screen.getByRole('dialog', 'Choose a Photo from the Catalog');
  await catalog.getByLabel('Search catalog').fill('Copper Tray');
  const option = catalog.getByRole('option', /Copper Tray DA-\d+/);
  await expect(option).toContainText('· Traditional Gifts');
  await option.tap();
  await catalog.getByRole('listbox', 'Copper Tray').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  await main.getByRole('group', 'Selected product photos').getByRole('button', 'Upload a new photo for generation only').setInputFiles(SCENE_PAGE_FIXTURE);
  await main.getByRole('radio', new RegExp(THEME.name_en)).tap();
  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });
  expect(await noHorizontalScroll(browser)).toBe(true);
  await app.screenshot('scene-page-generated-en-dark-390');

  await browser.route('**/api/staff/scene/marketing/*/save', (route) => route.fulfill(PENDING_SAVE));
  await main.getByRole('button', 'Save to Product Gallery').tap();
  await expect(main.getByRole('alert').filter({ hasText: 'waiting to publish' })).toBeVisible();
  await expect(main.getByRole('button', 'Retry Scene Publishing')).toBeVisible();
  const text = await main.textContent() ?? '';
  expect(ARABIC_INDIC_DIGITS.test(text)).toBe(false);
  expect(text).not.toContain('[object Object]');
  expect(await noHorizontalScroll(browser)).toBe(true);
  await app.screenshot('scene-page-publication-pending-en-dark-390');
  await browser.unroute('**/api/staff/scene/marketing/*/save');
});

test('an admin adds a generated scene to a new card in the direct-add window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Add Scene ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'add-scene-arabic-light');

  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  await intake.getByLabel('اسم المنتج').fill(productName);
  await intake.getByLabel('السعر المعتمد').fill('210');
  await intake.getByLabel('المادة والمواصفات').fill('خشب جوز مطعّم');
  await intake.getByLabel('الكمية المتاحة').fill('2');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  await draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles([FIXTURE, FIXTURE, FIXTURE, FIXTURE]);
  await expect(draft.getByRole('article')).toHaveCount(4);

  // «مشهد تسويقي» from the draft's primary photo, added explicitly: last, not primary, the fifth photo.
  const scene = intake.getByRole('region', 'مشهد تسويقي');
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible({ timeout: 15_000 });
  await expect(draft.getByRole('article')).toHaveCount(4);
  // The scene is paid for: neither saving the product nor closing the window loses it without a question (#404).
  const unkept = screen.getByRole('dialog', 'المشهد غير محفوظ');
  let sent = 0;
  await browser.route('**/api/admin/product-requests/direct-add', async (route) => { sent += 1; await route.continue(); });
  await intake.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(unkept).toContainText('إن تركته ضاع');
  await unkept.getByRole('button', 'العودة إلى المشهد').tap();
  await browser.keyboard.press('Escape');
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible();
  expect(sent).toBe(0);
  await browser.unroute('**/api/admin/product-requests/direct-add');
  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toBeDisabled();
  await expect(draft.getByRole('article')).toHaveCount(5);
  await expect(draft).toContainText('5 / 5');
  await expect(draft.getByRole('article', 'صورة المنتج رقم 5')).toContainText('مشهد تسويقي');
  await expect(draft.getByRole('article', 'صورة المنتج رقم 5')).not.toContainText('الصورة الأساسية');
  await expect(draft.getByRole('article', 'صورة المنتج رقم 1')).toContainText('الصورة الأساسية');
  // The scene counts toward 5: a full gallery cannot generate or take another photo.
  await expect(scene.getByRole('button', 'إعادة التوليد')).toBeDisabled();
  await expect(scene.getByRole('alert')).toBeVisible();
  expect(ARABIC_INDIC_DIGITS.test(await intake.textContent() ?? '')).toBe(false);
  await settleOnCard(browser, 'صورة المنتج رقم 5');
  await app.screenshot('direct-add-scene-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleOnCard(browser, 'صورة المنتج رقم 5');
  await app.screenshot('direct-add-scene-ar-light-390');
  await browser.setViewport({ width: 1280, height: 900 });

  // Move the scene earlier: the order is kept and the primary stays on photo 1.
  await movePhoto({ gallery: draft, expect }, 5, 4);
  await expect(draft.getByRole('article', 'صورة المنتج رقم 4')).toContainText('مشهد تسويقي');
  const [createResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add'),
    intake.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(createResponse.status).toBe(201);
  const productId = (await createResponse.json()).data.request.resolved_product.id as number;
  const created = await readGallery(browser, productId);
  expect(created.images.map((image) => [image.source, image.is_primary])).toEqual([
    ['uploaded', true],
    ['uploaded', false],
    ['uploaded', false],
    ['marketing_scene', false],
    ['uploaded', false],
  ]);
  expect(created.mirror).toBe(created.images[0].image_url);
});

test('the direct-add gallery rejects a wrong format and an oversized photo, and warns when the scene is still unpublished', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // Rejected files are made per run, so no oversized fixture is committed.
  const scratch = mkdtempSync(path.join(tmpdir(), 'admin-gallery-'));
  const textFile = path.join(scratch, 'notes.txt');
  const largeFile = path.join(scratch, 'large-photo.png');
  writeFileSync(textFile, 'not an image');
  writeFileSync(largeFile, Buffer.alloc(5 * 1024 * 1024 + 1024));
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'rejections-arabic-light');

  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  const dropZone = draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار');

  await dropZone.setInputFiles(textFile);
  await expect(draft.getByRole('alert')).toContainText('صيغة الملف غير مدعومة (notes.txt): الصيغ المسموحة هي JPEG وPNG وWebP فقط.');
  await expect(draft.getByRole('article')).toHaveCount(0);
  await dropZone.setInputFiles(largeFile);
  await expect(draft.getByRole('alert')).toContainText('حجم الملف "large-photo.png" يتجاوز الحد الأقصى 5 MB (5.0 MB).');
  await expect(draft.getByRole('article')).toHaveCount(0);
  expect(ARABIC_INDIC_DIGITS.test(await draft.textContent() ?? '')).toBe(false);

  await dropZone.setInputFiles(FIXTURE);
  await expect(draft.getByRole('article')).toHaveCount(1);
  await expect(draft.getByRole('alert')).toHaveCount(0);

  // The card was added while its approved scene awaits publication (ADR 0011): the window warns
  // instead of confirming. The response is stubbed: a storage failure cannot be forced from the browser.
  await browser.route('**/api/admin/product-requests/direct-add', (route) => route.fulfill({
    status: 201,
    json: { data: { request: { id: 9001, number: 'PR-9001', type: 'addition', status: 'approved', decision: 'direct_add', scene_publication_pending: true } } },
  }));
  await intake.getByLabel('اسم المنتج').fill(`E2E Pending Scene ${Date.now()}`);
  await intake.getByLabel('السعر المعتمد').fill('120');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس مطروق');
  await intake.getByLabel('الكمية المتاحة').fill('1');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  await intake.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(screen.getByText('أُضيف المنتج، لكن تعذّر نشر المشهد التسويقي بعد. أضفه مجدداً من «تعديل المنتج وصوره».')).toBeVisible();
  await expect(screen.getByText('أُضيف المنتج مع كميته')).toHaveCount(0);
});

test('an admin reviews a card-edit request in the editable proposal gallery', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Review Gallery ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'review-gallery-arabic-light');

  // A saved card with two photos, then a branch edit request that adds one photo and asks to remove one.
  const pngBlobScript = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    context.fillStyle = '#b48a3c';
    context.fillRect(0, 0, 480, 320);
    return new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  };
  const productId = await browser.evaluate(async ([name, script]: string[]) => {
    const makePng = new Function(`return (${script})()`) as () => Promise<Blob>;
    const token = decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const locations = (await (await fetch('/api/admin/product-requests/locations', { headers: { Accept: 'application/json' } })).json()).data.locations;
    const body = new FormData();
    body.append('store_id', String(locations[0].id));
    body.append('name', name);
    body.append('details', 'نحاس مطروق');
    body.append('price', '120');
    body.append('quantity', '1');
    body.append('images[]', await makePng(), 'front.png');
    body.append('images[]', await makePng(), 'side.png');
    const response = await fetch('/api/admin/product-requests/direct-add', { method: 'POST', body, headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } });
    return (await response.json()).data.request.resolved_product.id;
  }, [productName, pngBlobScript.toString()]);

  // Switch accounts on a plain API page, so the Admin app does not react to the session change.
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('manager'));
  const requestNumber = await browser.evaluate(async ([id, script]: [number, string]) => {
    const makePng = new Function(`return (${script})()`) as () => Promise<Blob>;
    const token = decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const snapshot = (await (await fetch(`/api/store-manager/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data;
    const entries = snapshot.images.map((image: { id: number; is_primary: boolean }, index: number) => ({ product_image_id: image.id, is_primary: image.is_primary, removed: index === 1 }));
    entries.push({ new_image_index: 0, is_primary: false, removed: false });
    // An add-window scene sent with the request but not placed in its gallery: the reviewer adds it.
    const themes = (await (await fetch('/api/staff/scene/themes', { headers: { Accept: 'application/json' } })).json()).themes;
    const sceneForm = new FormData();
    sceneForm.append('image', await makePng(), 'source.png');
    sceneForm.append('theme_id', String(themes[0].id));
    const draft = await (await fetch('/api/staff/scene/marketing', { method: 'POST', body: sceneForm, headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } })).json();
    const body = new FormData();
    body.append('scene_draft_id', draft.id);
    body.append('type', 'modification');
    body.append('product_id', String(id));
    body.append('gallery', JSON.stringify({ base_fingerprint: snapshot.fingerprint, revision: 0, entries }));
    body.append('images[]', await makePng(), 'proposed.png');
    const response = await fetch('/api/store-manager/product-requests', { method: 'POST', body, headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } });
    return (await response.json()).data.request.number;
  }, [productId, pngBlobScript.toString()]);
  await signInStaff(browser, credentials.user('admin'));

  await app.open('/?review-gallery=signed-in');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  const card = () => main.getByRole('row').filter({ hasText: requestNumber });
  await expect(card()).toBeVisible({ timeout: 10_000 });
  await card().getByRole('button', /مراجعة الطلب/).tap();
  const dialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const gallery = dialog.getByRole('region', 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)');
  await expect(gallery.getByRole('article')).toHaveCount(3, { timeout: 10_000 });
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 2')).toContainText('مطلوب حذفها');
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 3')).toContainText('مضافة');
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 1')).toContainText('الصورة الأساسية');

  // The request's scene enters the proposed gallery only through «إضافة إلى المعرض»: last, not primary.
  const [sceneResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/*/gallery/scene'),
    dialog.getByRole('region', 'المشهد التسويقي المرفق').getByRole('button', 'إضافة إلى المعرض').tap(),
  ]);
  expect(sceneResponse.status).toBe(200);
  await expect(gallery.getByRole('article')).toHaveCount(4, { timeout: 10_000 });
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 4')).toContainText('مشهد تسويقي');
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 4')).not.toContainText('الصورة الأساسية');
  await expect(dialog.getByRole('region', 'المشهد التسويقي المرفق')).toHaveCount(0);
  expect(ARABIC_INDIC_DIGITS.test(await dialog.textContent() ?? '')).toBe(false);
  await settleAtTop(browser);
  await app.screenshot('review-gallery-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleAtTop(browser);
  await app.screenshot('review-gallery-ar-light-390');
  await browser.setViewport({ width: 1280, height: 900 });

  // The reviewer keeps the photo the branch asked to remove and makes the added photo primary.
  const published = await publishedPhotos(browser, productId);
  expect(published.images).toHaveLength(2);
  await gallery.getByRole('article', 'صورة المنتج رقم 2').getByRole('button', 'إبقاء الصورة').tap();
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 2')).not.toContainText('مطلوب حذفها');
  await gallery.getByRole('article', 'صورة المنتج رقم 3').getByRole('button', 'تعيين كرئيسية').tap();
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 3')).toContainText('الصورة الأساسية');
  expect(await publishedPhotos(browser, productId)).toEqual(published);
  const [reviewResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/*/review'),
    dialog.getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(reviewResponse.status).toBe(200);
  await expect.poll(async () => (await readGallery(browser, productId)).images.map((image) => [image.source, image.is_primary]))
    .toEqual([['uploaded', false], ['uploaded', false], ['uploaded', true], ['marketing_scene', false]]);
  await expect(dialog).toHaveCount(0);
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  // Nobody has to decide about it any more, so its name opens it.
  await card().getByRole('button').first().tap();
  const approved = dialog.getByRole('region', 'الصور المقترحة / المعتمدة');
  await expect(approved.getByRole('article')).toHaveCount(4);
  await expect(approved.getByRole('button', /حذف|إبقاء|تعيين|تقديم|تأخير|اسحب|رفع/)).toHaveCount(0);
  await expect(approved.getByRole('button', /معاينة مكبّرة للصورة/)).toHaveCount(4);
});
