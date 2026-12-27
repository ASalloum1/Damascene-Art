// Shared steps for the Admin «توليد المشهد التسويقي» page (#280 design A, spec #337). The page
// runs against the e2e stack's scene-generation stand-in (frontend/e2e-stack.mjs), which answers
// every scene with tests/fixtures/gallery-landscape.png (480x320).
import { readFileSync } from 'node:fs';
import { expect } from 'e2e';
import { sceneTheme } from '../../../tests/support/sceneTheme.mjs';
import { staffXsrfToken } from './staffSignIn';

/** The theme the scene steps choose, by the names the scene service gives it. */
export const THEME = sceneTheme('old_damascus_wall');
export const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;
/** The generate request only; `/save` and the preview link do not match it. */
export const GENERATE = '**/api/staff/scene/marketing';
/** How many paid scenes are left (#404). */
export const ALLOWANCE = '**/api/staff/scene/allowance';
export const SAVE = '**/api/staff/scene/marketing/*/save';
/** The signed 30-minute preview link of a generated scene (ADR 0011). */
export const PREVIEW = '**/api/scene/marketing-drafts/*/preview*';
/** An 8x8 photo: a different shape from the stand-in's 480x320 scene. */
export const SQUARE_PHOTO = 'tests/fixtures/product-request.png';
export const LANDSCAPE_PHOTO = 'tests/fixtures/gallery-landscape.png';
/** The seeded two-photo Copper Tray (E2EProductGallerySeeder). Its code keeps it apart from cards
 * that other tests in the suite create with "Copper Tray" inside a longer name. */
export const COPPER_TRAY_OPTION = /Copper Tray DA-\d+/;

export const AR = {
  title: 'توليد المشهد التسويقي',
  catalog: 'اختيار من الكتالوج',
  changeCatalog: 'تغيير من الكتالوج',
  catalogDialog: 'اختيار صورة من الكتالوج',
  search: 'البحث في الكتالوج',
  generate: 'توليد المشهد',
  generateAnother: 'توليد مشهد آخر',
  retry: 'إعادة المحاولة',
  stage: 'معاينة المشهد التسويقي',
  compare: 'جنباً إلى جنب',
  strip: 'صور المنتج المختار',
  addPhoto: 'رفع صورة جديدة للتوليد فقط',
  uploadedThumb: 'صورة مرفوعة للتوليد فقط',
  removePhoto: 'إزالة الصورة',
  result: 'المشهد التسويقي المُولَّد',
  original: 'صورة المصدر الأصلية',
  toggle: 'التبديل بين النتيجة والأصل',
  save: 'حفظ في معرض المنتج',
  saved: 'تم الحفظ في المعرض',
  download: 'تنزيل',
  downloadScene: 'تنزيل المشهد',
  zoom: 'تكبير الصورة',
  discard: 'إزالة المعاينة',
};

export async function setPreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark', marker: string) {
  await app.open(`/?marketing-scene=${marker}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/?marketing-scene=${marker}`);
}

/** Opens the page from the sidebar, as staff do. */
export async function openScenePage(screen, english = false) {
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('link', english ? 'Marketing Scene' : AR.title).tap();
  await expect(main.getByRole('heading', english ? 'Marketing Scene' : AR.title, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('radio')).toHaveCount(7, { timeout: 10_000 });
  return main;
}

/** The catalog window (portalled outside `main`), opened from its button. */
export async function openCatalog(screen, english = false) {
  const main = screen.getByRole('main');
  await main.getByRole('button', english ? /Catalog$/ : /الكتالوج$/).tap();
  const dialog = screen.getByRole('dialog', english ? 'Choose a Photo from the Catalog' : AR.catalogDialog);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Searches the catalog and taps the product's card. */
export async function tapCatalogProduct(dialog, query: string, name: string | RegExp = query, english = false) {
  await dialog.getByLabel(english ? 'Search catalog' : AR.search).fill(query);
  await dialog.getByRole('option', typeof name === 'string' ? new RegExp(name) : name).tap();
}

export async function chooseTheme(main, english = false) {
  const theme = main.getByRole('radio', new RegExp(english ? THEME.name_en : THEME.name_ar));
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-checked', 'true');
}

type GalleryRow = { id: number; is_primary: boolean; source: string; image_url: string };

/** A catalog product's saved gallery, read through the Admin API. */
export async function productGallery(browser, name: string): Promise<{ id: number; images: GalleryRow[] }> {
  return browser.evaluate(async (productName: string) => {
    const products = (await (await fetch('/api/admin/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const product = products.find((item: { name: string }) => item.name === productName);
    if (!product) throw new Error(`The catalog product ${productName} is missing.`);
    const response = await fetch(`/api/admin/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { id: product.id as number, images: (await response.json()).data.images };
  }, name);
}

/** Every product's gallery size, by product id. */
export async function galleryCounts(browser): Promise<Record<string, number>> {
  return browser.evaluate(async () => {
    const products = (await (await fetch('/api/admin/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    return Object.fromEntries(products.map((product: { id: number; images: string[] }) => [String(product.id), product.images.length]));
  });
}

/**
 * Creates a product of the test's own through the Admin API, with an Arabic name, an optional
 * English one and `photos` uploaded in order (the first becomes primary). Returns its id.
 */
export async function createProduct(browser, { name, nameEn, photos }: { name: string; nameEn?: string; photos: string[] }): Promise<number> {
  const token = await staffXsrfToken(browser);
  const files = photos.map((photo, index) => ({ name: `photo-${index + 1}.png`, base64: readFileSync(photo).toString('base64') }));
  return browser.evaluate(async ([fields, uploads, xsrf]: [Record<string, unknown>, { name: string; base64: string }[], string]) => {
    const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf };
    const stores = (await (await fetch('/api/admin/stores', { headers })).json()).data.stores;
    const created = await fetch('/api/admin/products', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...fields, store_id: stores[0].id, price: 40, quantity: 2 }),
    });
    if (created.status !== 201) throw new Error(`createProduct: ${created.status} ${await created.text()}`);
    const id = (await created.json()).data.product.id;
    const form = new FormData();
    for (const upload of uploads) {
      const bytes = Uint8Array.from(atob(upload.base64), (char) => char.charCodeAt(0));
      form.append('images[]', new File([bytes], upload.name, { type: 'image/png' }));
    }
    const stored = await fetch(`/api/admin/products/${id}/images`, { method: 'POST', headers, body: form });
    if (stored.status !== 201) throw new Error(`createProduct images: ${stored.status} ${await stored.text()}`);
    return id;
  }, [{ name, name_en: nameEn ?? '' }, files, token]);
}

/** A product's gallery by id. */
export async function galleryOf(browser, id: number): Promise<{ images: GalleryRow[]; mirror: string | null }> {
  return browser.evaluate(async (productId: number) => {
    const [gallery, product] = await Promise.all([
      fetch(`/api/admin/products/${productId}/images`, { headers: { Accept: 'application/json' } }),
      fetch(`/api/admin/products/${productId}`, { headers: { Accept: 'application/json' } }),
    ]);
    return { images: (await gallery.json()).data.images, mirror: (await product.json()).data.product.image };
  }, id);
}
