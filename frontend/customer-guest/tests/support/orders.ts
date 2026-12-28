import type { Browser } from '@e2e-dev/web';
import type { App, Screen } from 'e2e';
import { expect } from 'e2e';
import { signInAs } from './account.ts';

// «طلباتي» and the page of one order, in Arabic (src/my-orders/).

const main = (screen: Screen) => screen.getByRole('main');

/** Opens «طلباتي» without being signed in, signs in from there as a seeded customer, and is back on it. */
export async function signInToOrders(app: App, screen: Screen, name: string) {
  await app.open('/orders');
  await main(screen).getByRole('link', 'تسجيل الدخول').tap();
  await signInAs(screen, name);
  await expect(pastOrders(screen)).toBeVisible({ timeout: 10_000 });
}

/** The orders that are over, by month. */
export const pastOrders = (screen: Screen) => main(screen).getByRole('region', 'طلبات سابقة');
/** The row of an order that is over, by a word that stands in it: its product or its status. */
export const pastOrder = (screen: Screen, text: string) => pastOrders(screen).getByRole('listitem').filter({ hasText: text });
/** The heading of an order's page. It says where the order is, not its number. */
export const orderTitle = (screen: Screen, title: string) => main(screen).getByRole('heading', title, { level: 1 });
/** The paper on an order's page: its number, its products and what they cost. */
export const receipt = (screen: Screen) => main(screen).getByRole('region', 'إيصال الطلب');
/** Opens the form that asks for a return. */
export const askReturn = (screen: Screen) => main(screen).getByRole('button', 'أريد أن أُرجع شيئاً');
export const returnForm = (screen: Screen) => main(screen).getByRole('form', 'ماذا تريد أن تُرجع؟');

/** The text of the element that has the keyboard, or nothing when the page has lost it. */
export const focusedText = (browser: Browser) => browser.evaluate(() => (document.activeElement === document.body ? '' : document.activeElement?.textContent ?? ''));

const RATING = /^(تقييم المتجر لهذا الطلب|Store rating for this order)$/;
/** The window that asks how the store dealt with an order. It opens from the order's page, or from the email that asks. */
export const ratingWindow = (screen: Screen) => screen.getByRole('dialog').filter({ has: screen.getByRole('region', RATING) });
/** The small paper tag with the same question, which the site lays over a page by itself. */
export const ratingTag = (screen: Screen) => screen.getByRole('complementary', RATING);

/** Opens an order's address without being signed in, and signs in from there. */
export async function signInAtOrder(browser: Browser, screen: Screen, link: string, name: string) {
  await browser.goto(link);
  await main(screen).getByRole('link', 'تسجيل الدخول').tap({ timeout: 15_000 });
  await expect(browser).toHaveURL('/login');
  // A phone reloads the page while the customer looks for the password.
  await browser.reload();
  await signInAs(screen, name);
}
