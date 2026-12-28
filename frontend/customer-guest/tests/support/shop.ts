import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Locator, Screen } from 'e2e';
import { banner } from './header.ts';

// The cards of the shop (src/parts/PieceCard.tsx), the same ones on every page: one link with the name and the price of
// the product, and a heart beside it.

/** The available products of the seeders, the newest first: E2ESceneGallerySeeder, E2ECheckoutSeeder, CatalogSeeder and, a year older, E2ECustomerSceneProductsSeeder. */
export const CATALOG = ['E2E Scene Gallery Product', 'Limited Quantity Bowl', 'Gift Basket', 'Ramadan Candle Set', 'Wall Hanging', 'Ceramic Vase', 'Damascus Lantern', 'Copper Tray', 'Wooden Box', 'Mosaic Mirror'];
export const SCENE_PRODUCTS = ['صندوق طاولة زهر مطعّم بالصدف', 'صينية مثمّنة محفورة ومطعّمة بالصدف', 'شنتة خشب بأربع نجوم من الصدف', 'صندوق موزاييك مثمّن', 'صندوق بأغصان الصدف الأبيض'];

/** A card without a photo says so before the name. */
const starting = (name: string) => new RegExp(`^(?:لا توجد صورة بعد |No picture yet )?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

/** The names on the cards of the open page, in the order they stand in. */
export const cardNames = (browser: Browser) => browser.locator('main ul.grid .card-name');
/** The card of a product: its link and its heart. */
export const card = (browser: Browser, name: string) => browser.locator('main ul.grid > li').filter({ hasText: name });
/** The link of a product's card. Its name goes on with the price. */
export const productLink = (scope: Pick<Locator, 'getByRole'>, name: string) => scope.getByRole('link', starting(name));
/** The heart of a product. It keeps its name and says by `aria-pressed` whether the product is saved. */
export const heart = (scope: Pick<Locator, 'getByRole'>, name: string) => scope.getByRole('button', `إضافة ${name} إلى المفضلة`);

/** The button of the list of categories, in Arabic or English: «التصنيف: الكل» in the shop, «التصنيفات» on the home page. */
export const kindButton = (screen: Screen) => screen.getByRole('main').getByRole('button', /^(التصنيف|Categor)/);
/** The open list of categories. Each line is a link with the name and the number of its products. */
export const kindList = (screen: Screen) => screen.getByRole('main').getByRole('navigation', /^(التصنيفات|Categories)$/);
/** Chooses a category in the list. «الكل» shows every product. */
export async function chooseKind(screen: Screen, name: string) {
  const button = kindButton(screen);
  if (await button.getAttribute('aria-expanded') !== 'true') await button.tap();
  await kindList(screen).getByRole('link', starting(name)).tap();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
}

/** Searches from the header, as a customer does, on the page /search. */
export async function searchFor(screen: Screen, words: string) {
  const main = screen.getByRole('main');
  await banner(screen).getByRole('link', 'البحث').tap();
  await main.getByRole('searchbox', 'عمّ تبحث؟').fill(words);
  await main.getByRole('button', 'ابحث').tap();
}
