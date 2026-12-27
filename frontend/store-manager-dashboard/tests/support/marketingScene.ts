// Shared steps for the online manager's «توليد المشهد التسويقي» page (#280 design A, spec #337,
// ticket #347): the same workspace as the Admin page. The page runs against the e2e stack's
// scene-generation stand-in (scripts/e2e-stack.js), which answers every scene with
// tests/fixtures/product-request.png (8x8).
import { expect } from 'e2e';
import { sceneTheme } from '../../../tests/support/sceneTheme.mjs';
import { openFromRail } from './staffShell.ts';

/** The theme the scene steps choose, by the names the scene service gives it. */
export const THEME = sceneTheme('old_damascus_wall');
export const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;
/** The generate request only; `/save` and the preview link do not match it. */
export const GENERATE = '**/api/staff/scene/marketing';
export const SAVE = '**/api/staff/scene/marketing/*/save';
/** The signed 30-minute preview link of a generated scene (ADR 0011). */
export const PREVIEW = '**/api/scene/marketing-drafts/*/preview*';
/** An 8x8 photo: the stand-in's scene. */
export const SQUARE_PHOTO = 'tests/fixtures/product-request.png';
/** A 480x320 photo: a source of a different shape from the stand-in's scene. */
export const LANDSCAPE_PHOTO = 'tests/fixtures/gallery-landscape.png';

export const AR = {
  title: 'توليد المشهد التسويقي',
  catalog: 'اختيار من الكتالوج',
  changeCatalog: 'تغيير من الكتالوج',
  catalogDialog: 'اختيار صورة من الكتالوج',
  search: 'البحث في الكتالوج',
  dropZone: /اسحب صورة المنتج هنا/,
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
  save: 'حفظ في معرض المنتج',
  saved: 'تم الحفظ في المعرض',
  downloadScene: 'تنزيل المشهد',
  zoom: 'تكبير الصورة',
  discard: 'إزالة المعاينة',
};

/** Stores the staff language and theme, then reloads the dashboard with them. */
export async function setPreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark', marker: string) {
  await app.open(`/store/?marketing-scene=${marker}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/store/?marketing-scene=${marker}`);
}

/** Waits for the workspace: its title and the seven styles. */
export async function expectScenePage(screen, english = false) {
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', english ? 'Marketing Scene' : AR.title, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('radio')).toHaveCount(7, { timeout: 10_000 });
  return main;
}

/** Opens the page from the sidebar, as staff do. */
export async function openScenePage(screen, english = false) {
  await openFromRail(screen, english ? 'Marketing Scene' : AR.title);
  return expectScenePage(screen, english);
}

/** The catalog window (portalled outside `main`), opened from its button. */
export async function openCatalog(screen, english = false) {
  await screen.getByRole('main').getByRole('button', english ? /Catalog$/ : /الكتالوج$/).tap();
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

export function toasts(screen, english = false) {
  return screen.getByRole('region', english ? 'Notifications' : 'الإشعارات');
}

type GalleryRow = { id: number; is_primary: boolean; source: string; image_url: string };

/**
 * A catalog product's saved gallery, read through the online manager's API, with the number of
 * photos its catalog card lists (`listed`: one photo is picked at once, more open the photos).
 */
export async function productGallery(browser, name: string): Promise<{ id: number; listed: number; images: GalleryRow[] }> {
  return browser.evaluate(async (productName: string) => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const product = products.find((item: { name: string }) => item.name === productName);
    if (!product) throw new Error(`The catalog product ${productName} is missing.`);
    const response = await fetch(`/api/online-manager/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { id: product.id as number, listed: (product.images ?? []).length as number, images: (await response.json()).data.images };
  }, name);
}

/** Every product's gallery size, by product id. */
export async function galleryCounts(browser): Promise<Record<string, number>> {
  return browser.evaluate(async () => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    return Object.fromEntries(products.map((product: { id: number; images: string[] }) => [String(product.id), product.images.length]));
  });
}

export async function noHorizontalScroll(browser) {
  return browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}
