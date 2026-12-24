import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #131 owner review: the Admin direct-add and «تعديل المنتج وصوره» windows show «مشهد تسويقي» directly under
// the gallery from the moment they open (approved #98 design A, prototype/product-multi-images @ e13c4f18),
// and their toasts follow the window's language and direction.
const FIXTURE = 'tests/fixtures/gallery-landscape.png';

async function setPreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open(`/?window-states=${language}-${theme}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/?window-states=${language}-${theme}`);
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
async function expectToast(screen, browser, { english, text }: { english: boolean; text: string }) {
  const toast = screen.getByRole('region', english ? 'Notifications' : 'الإشعارات').getByRole('alert').filter({ hasText: text });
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

test('the Admin add and edit windows show the scene section under the gallery and raise toasts in the window language', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Window State ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark');

  await screen.getByRole('navigation').getByRole('link', 'Products').tap();
  await main.getByRole('button', 'Add Product', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'Add New Product');
  const scene = intake.getByRole('region', 'Marketing Scene');
  await expect(scene).toBeVisible();
  await expect(scene.getByText('Waiting for product photo')).toBeVisible();
  await expect(scene.getByRole('button', 'Generate Scene')).toBeDisabled();
  await expectSceneUnderGallery(browser, 'Product Photos', 'Marketing Scene', 'Product Name');

  // The submit error reads left to right in English.
  await expect(intake.getByRole('tab', 'Photos & scene')).toHaveAttribute('aria-selected', 'true');
  await intake.getByRole('button', 'Add & Approve Now').tap();
  await expect(intake.getByRole('tab', 'Information')).toHaveAttribute('aria-selected', 'true');
  await expect(intake.getByLabel('Product Name')).toBeFocused();
  await intake.getByLabel('Product Name').fill(productName);
  await intake.getByLabel('Approved price').fill('70');
  await intake.getByLabel('Material & Specifications').fill('Damascene brass');
  await intake.getByLabel('Available quantity').fill('1');
  await intake.getByRole('button', 'Add & Approve Now').tap();
  await expect(intake.getByRole('alert').filter({ hasText: 'Add at least one photo to create this product.' }).first()).toBeVisible();
  expect(await messageDirection(browser, 'Add at least one photo to create this product.')).toBe('ltr');

  const draft = intake.getByRole('region', 'Product Photos');
  await draft.getByRole('button', 'Upload product photos by dragging or clicking').setInputFiles([FIXTURE, FIXTURE, FIXTURE]);
  await draft.getByRole('button', 'Delete photo 2').tap();
  await expect(screen.getByRole('dialog', /Confirm deleting photo/)).toHaveCount(0);
  await expect(screen.getByRole('group', /Confirm deleting photo/)).toHaveCount(0);
  await expect(draft.getByRole('article')).toHaveCount(2);
  await expect(draft.getByRole('button', 'Delete photo 2')).toBeFocused();
  await expect(scene.getByText('Source photo ready for scene generation')).toBeVisible();
  await expect(scene.getByRole('button', 'Generate Scene')).toBeEnabled();
  const [created] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add'),
    intake.getByRole('button', 'Add & Approve Now').tap(),
  ]);
  expect(created.status).toBe(201);
  await expectToast(screen, browser, { english: true, text: 'The quantity was added to the selected location.' });

  // «تعديل المنتج وصوره»: live gallery, then the scene section, then the card fields.
  const row = main.getByRole('row').filter({ hasText: productName });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Edit Product & Photos').tap();
  const edit = screen.getByRole('dialog', `Edit Product & Photos: ${productName}`);
  const gallery = edit.getByRole('region', 'Manage Product Photos');
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect(edit.getByRole('region', 'Marketing Scene').getByText('Source photo ready for scene generation')).toBeVisible();
  await expectSceneUnderGallery(browser, 'Manage Product Photos', 'Marketing Scene', 'Product Name');
  const productId = (await created.json()).data.request.resolved_product.id;
  const base = `**/api/admin/products/${productId}/images`;
  await browser.route(`${base}/*`, (route) => route.fulfill({ status: 503, json: { message: 'Internal storage failure' } }));
  await gallery.getByRole('button', 'Delete photo 1').tap();
  const [reload] = await Promise.all([
    browser.waitForResponse(base),
    screen.getByRole('group', 'Confirm deleting photo 1').getByRole('button', 'Delete', { exact: true }).tap(),
  ]);
  expect(reload.status).toBe(200);
  await expectToast(screen, browser, { english: true, text: 'Could not save the gallery. Try again.' });
  await expect(gallery.getByRole('article')).toHaveCount(2);
  await expect(gallery.getByRole('article', 'Product photo 1')).toContainText('Primary Photo');
  await expect(gallery.getByRole('status').filter({ hasText: /photo removed/i })).toHaveCount(0);
  await browser.unroute(`${base}/*`);
  await edit.getByRole('button', 'Close').tap();
  await expect(edit).toHaveCount(0);

  // Arabic: the pending-scene warning reads right to left. A storage failure cannot be forced from the
  // browser, so the direct-add response is stubbed.
  await browser.route('**/api/admin/product-requests/direct-add', (route) => route.fulfill({
    status: 201,
    json: { data: { request: { id: 9201, number: 'PR-9201', type: 'addition', status: 'approved', decision: 'direct_add', scene_publication_pending: true } } },
  }));
  await setPreferences(app, browser, 'ar', 'light');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const arabic = screen.getByRole('dialog', 'إضافة منتج جديد');
  await expect(arabic.getByRole('region', 'مشهد تسويقي').getByText('بانتظار صورة المنتج')).toBeVisible();
  await expectSceneUnderGallery(browser, 'صور المنتج', 'مشهد تسويقي', 'اسم المنتج');
  await arabic.getByRole('region', 'صور المنتج').getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles(FIXTURE);
  await arabic.getByRole('tab', 'المعلومات').tap();
  await arabic.getByLabel('اسم المنتج').fill(`${productName} AR`);
  await arabic.getByLabel('السعر المعتمد').fill('70');
  await arabic.getByLabel('المادة والمواصفات').fill('نحاس دمشقي');
  await arabic.getByLabel('الكمية المتاحة').fill('1');
  await arabic.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expectToast(screen, browser, { english: false, text: 'أُضيف المنتج، لكن تعذّر نشر المشهد التسويقي بعد.' });
});
