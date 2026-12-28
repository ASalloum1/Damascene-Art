import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';

// The page «المنتج في غرفتك» (src/in-room/), read in Arabic: a product of the shop, a photo of the place, and the
// customer's words for where. Pictures come from the stack's stand-in (scripts/e2e-stack.js), never from a model.

export const PLACE_PHOTO = 'tests/fixtures/reference.png';
/** A product of the test shop with a photo of its own. */
export const SHOWN_PRODUCT = 'E2E Scene Gallery Product';
/** The pictures in the list of the last ones, and the one on show. */
export const LAST_ONES = '.rm-last li button';
const MADE = '.rm-answer figure img';

/** Where the words go. The page is open when it is here: the title is a question that fills itself. */
export const whereField = (screen: Screen) => screen.getByRole('main').getByRole('textbox', /^أين نضعه؟/);
/** It rests for five seconds after a picture was asked for. */
export const makeButton = (screen: Screen) => screen.getByRole('main').getByRole('button', 'اصنع الصورة');
/** The picture that was made. It is named after the customer's words. */
export const madePicture = (screen: Screen, words: string) => screen.getByRole('main').getByRole('region', 'صورتك').getByRole('img', words);
export const productDialog = (screen: Screen) => screen.getByRole('dialog', 'أي منتج تريد أن تراه؟');

export async function chooseProduct(screen: Screen, name = SHOWN_PRODUCT) {
  const product = screen.getByRole('main').getByRole('region', 'المنتج', { exact: true });
  await product.getByRole('button', /^(اختر منتجاً|غيّر المنتج)$/).tap();
  await productDialog(screen).getByRole('button').filter({ hasText: name }).tap();
  await expect(product.getByText(name, { exact: true })).toBeVisible();
}

export async function addPlacePhoto(screen: Screen, photo = PLACE_PHOTO) {
  const place = screen.getByRole('main').getByRole('region', 'صورة المكان');
  await place.getByRole('button', /^(ارفع صورة المكان|غيّر الصورة)$/).setInputFiles(photo);
  await expect(place.getByRole('img', 'صورة المكان التي اخترتها')).toBeVisible();
}

/** Everything a picture needs is chosen and written, and the button may be pressed. */
export async function prepareScene(screen: Screen, words: string) {
  await expect(whereField(screen)).toBeVisible({ timeout: 10_000 });
  await chooseProduct(screen);
  await addPlacePhoto(screen);
  await whereField(screen).fill(words);
  await expect(makeButton(screen)).toBeEnabled({ timeout: 10_000 });
}

/** The paths of the pictures that a selector finds, in order. */
export const picturePaths = async (browser: Browser, selector: string) => await browser.evaluate((css: string) => Array.from(
  document.querySelectorAll(css), (image) => new URL(image.getAttribute('src') ?? '', location.href).pathname,
), selector) as string[];
export const shownPath = async (browser: Browser) => (await picturePaths(browser, MADE))[0] ?? null;

/**
 * The custom order that «اطلب منتجاً كما في الصورة» opens: the words of the picture stand in it, "next" goes on with
 * them as they are, and the picture is its photo.
 */
export async function expectSceneInOrder(screen: Screen, words: string) {
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'ماذا نصنع لك؟')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('textbox', /^صِف ما تحتاجه/)).toHaveValue(words);
  await main.getByRole('button', 'التالي: الميزانية والصورة').tap();
  await expect(main.getByRole('heading', 'ما ميزانيتك تقريباً؟')).toBeVisible();
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج في غرفتك')).toBeVisible({ timeout: 10_000 });
}
