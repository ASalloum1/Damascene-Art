import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #131: the «مشهد تسويقي» section in the add and edit-request windows, as in the approved #98
// design A (prototype/product-multi-images @ e13c4f18, ProductIntakeDialogPrototype and the edit
// window). The scene is generated before the card or request exists and joins the gallery only on
// an explicit «إضافة إلى المعرض»: last, never primary, and counted toward the 5-photo limit.
const PHOTO = 'tests/fixtures/product-request.png';
const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

async function usePreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open('/store/');
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/store/?scene-preferences=${language}-${theme}`);
}

async function expectNoHorizontalScroll(browser) {
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
}

/** Lets the window settle and brings a region to the top before an evidence screenshot. */
async function settleOn(browser, regionName: string) {
  await browser.evaluate(async (name: string) => {
    const region = [...document.querySelectorAll('[role="dialog"] section[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    region?.scrollIntoView({ block: 'start' });
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  }, regionName);
}

/** Brings one gallery card into view before an evidence screenshot, so the shot shows the scene inside the gallery. */
async function settleOnCard(browser, cardName: string) {
  await browser.evaluate(async (name: string) => {
    const card = [...document.querySelectorAll('[role="dialog"] article[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    card?.scrollIntoView({ block: 'center' });
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  }, cardName);
}

test('a branch manager adds a generated scene to a new product request', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Branch Scene ${Date.now()}`;
  await usePreferences(app, browser, 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const dialog = screen.getByRole('dialog', 'إضافة منتج جديد');
  const gallery = dialog.getByRole('region', 'صور المنتج');
  const card = (position: number) => gallery.getByRole('article', `صورة المنتج رقم ${position}`);
  await gallery.getByLabel('اختيار صور المعرض').setInputFiles([PHOTO, PHOTO, PHOTO]);
  await expect(gallery.getByRole('article')).toHaveCount(3);
  await expect(gallery.getByText('تمت إضافة 3 صور (3/5).')).toBeVisible();
  await expect(dialog).toHaveAttribute('dir', 'rtl');
  // A new product's photos are unsaved drafts: removing one needs no confirm, as in the Admin and online add forms.
  await card(3).getByRole('button', 'حذف الصورة 3').tap();
  await expect(gallery.getByRole('group', /تأكيد حذف الصورة/)).toHaveCount(0);
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await expect(gallery.getByText('تمت إزالة الصورة من المعرض.')).toBeVisible();
  await expect(card(2).getByRole('button', 'حذف الصورة 2')).toBeFocused();

  const scene = dialog.getByRole('region', 'مشهد تسويقي');
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible({ timeout: 15_000 });
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toBeDisabled();
  await expect(gallery.getByRole('article')).toHaveCount(3);
  await expect(gallery.getByText('3 / 5', { exact: true })).toBeVisible();
  // The earlier removal notice no longer describes the gallery once the scene joined it.
  await expect(gallery.getByText('تمت إزالة الصورة من المعرض.')).toHaveCount(0);
  await expect(card(3)).toContainText('مشهد تسويقي');
  await expect(card(3).getByText('الصورة الأساسية')).toHaveCount(0);
  await expect(card(1).getByText('الصورة الأساسية')).toBeVisible();

  await dialog.getByRole('tab', 'المعلومات').tap();
  await dialog.getByLabel('اسم المنتج').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('مزهرية زجاجية مذهّبة');
  await dialog.getByLabel('السعر المقترح').fill('95');
  await dialog.getByLabel('الكمية المتاحة').fill('2');
  expect(ARABIC_INDIC_DIGITS.test(await dialog.textContent() ?? '')).toBe(false);
  await dialog.getByRole('tab', 'الصور والمشهد').tap();
  await settleOn(browser, 'صور المنتج');
  await app.screenshot('branch-add-scene-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  await expectNoHorizontalScroll(browser);
  await settleOnCard(browser, 'صورة المنتج رقم 3');
  await app.screenshot('branch-add-scene-ar-light-390');
  await browser.setViewport({ width: 1280, height: 800 });

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    dialog.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(response.status).toBe(201);
  const entries = (await response.json()).data.request.proposal.gallery.entries;
  expect(entries.map((entry: { source: string; is_primary: boolean }) => [entry.source, entry.is_primary])).toEqual([
    ['uploaded', true],
    ['uploaded', false],
    ['marketing_scene', false],
  ]);
});

test('a branch manager proposes a generated scene in an English dark edit request', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = 'E2E Scene Gallery Product';
  await usePreferences(app, browser, 'en', 'dark');
  await browser.setViewport({ width: 1280, height: 800 });
  const before = await browser.evaluate(async (name: string) => {
    const products = (await (await fetch('/api/store-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const product = products.find((item: { name: string }) => item.name === name);
    if (!product) throw new Error('The E2E scene gallery fixture is missing.');
    const images = (await (await fetch(`/api/store-manager/products/${product.id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images;
    return { id: product.id as number, images };
  }, productName);

  await openFromRail(screen, 'Products');
  await main.getByLabel('Search name or QR…').fill(productName);
  const row = main.getByRole('row').filter({ hasText: productName });
  await row.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Request Edit').tap();
  const dialog = screen.getByRole('dialog', `Request Edit: ${productName}`);
  // The window follows the English direction (LTR), not only its content.
  await expect(dialog).toHaveAttribute('dir', 'ltr');
  const gallery = dialog.getByRole('region', 'Proposed Product Photos');
  const saved = before.images.length;
  await expect(gallery.getByRole('article')).toHaveCount(saved, { timeout: 10_000 });

  const scene = dialog.getByRole('region', 'Marketing Scene');
  await scene.getByRole('button', 'Generate Scene').tap();
  await expect(scene.getByRole('img', 'Proposed marketing scene preview')).toBeVisible({ timeout: 15_000 });
  await scene.getByRole('button', 'Add to gallery').tap();
  await expect(gallery.getByRole('article')).toHaveCount(saved + 1);
  const sceneCard = gallery.getByRole('article', `Product photo ${saved + 1}`);
  await expect(sceneCard.getByText('Added')).toBeVisible();
  await expect(sceneCard.getByText('Primary Photo')).toHaveCount(0);
  await expect(gallery.getByText(`${saved + 1} / 5`, { exact: true })).toBeVisible();
  await settleOnCard(browser, `Product photo ${saved + 1}`);
  await app.screenshot('branch-edit-scene-en-dark-1280');
  await browser.setViewport({ width: 390, height: 844 });
  await expectNoHorizontalScroll(browser);
  await app.screenshot('branch-edit-scene-en-dark-390');
  await browser.setViewport({ width: 1280, height: 800 });

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    dialog.getByRole('button', 'Submit Edit Request').tap(),
  ]);
  expect(response.status).toBe(201);
  const entries = (await response.json()).data.request.proposal.gallery.entries;
  expect(entries.at(-1).source).toBe('marketing_scene');
  expect(entries.at(-1).is_primary).toBe(false);
  // The saved card is untouched until a reviewer approves the request.
  const after = await browser.evaluate(async (id: number) => (await (await fetch(`/api/store-manager/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images, before.id);
  expect(after).toEqual(before.images);
});

test('an online manager fills the fifth photo with a generated scene in the add window', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Online Scene ${Date.now()}`;
  await usePreferences(app, browser, 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 800 });
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const dialog = screen.getByRole('dialog', 'إضافة منتج جديد');
  const gallery = dialog.getByRole('region', 'صور المنتج');
  await gallery.getByLabel('اختيار صور المعرض').setInputFiles([PHOTO, PHOTO, PHOTO, PHOTO]);
  await expect(gallery.getByRole('article')).toHaveCount(4);
  const scene = dialog.getByRole('region', 'مشهد تسويقي');
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible({ timeout: 15_000 });
  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(gallery.getByRole('article')).toHaveCount(5);
  await expect(gallery.getByText('5 / 5', { exact: true })).toBeVisible();
  // The scene counts toward 5: a full gallery cannot generate another.
  await expect(scene.getByRole('button', 'إعادة التوليد')).toBeDisabled();
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 5')).toContainText('مشهد تسويقي');
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 1').getByText('الصورة الأساسية')).toBeVisible();
  await dialog.getByRole('tab', 'المعلومات').tap();
  await dialog.getByLabel('اسم المنتج').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('صندوق صدف دمشقي');
  await dialog.getByLabel('السعر المقترح').fill('130');
  await dialog.getByLabel('الكمية المتاحة').fill('1');
  await dialog.getByRole('tab', 'الصور والمشهد').tap();
  await settleOnCard(browser, 'صورة المنتج رقم 5');
  await app.screenshot('online-add-scene-ar-light-1280');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/direct-add'),
    dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  const productId = (await response.json()).data.request.resolved_product.id as number;
  const persisted = await browser.evaluate(async (id: number) => (await (await fetch(`/api/online-manager/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images, productId);
  expect(persisted.map((image: { source: string; is_primary: boolean }) => [image.source, image.is_primary])).toEqual([
    ['uploaded', true],
    ['uploaded', false],
    ['uploaded', false],
    ['uploaded', false],
    ['marketing_scene', false],
  ]);
});
