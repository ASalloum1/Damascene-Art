import type { Screen } from 'e2e';
import { expect } from 'e2e';

// The header of every page (src/header/). On a computer: three words, the language, the search, the account and the
// cart. On a phone: the menu button and the cart, and the rest in the menu. Names in Arabic and in English.

export const banner = (screen: Screen) => screen.getByRole('banner');

/** The account button of a visitor who is not signed in. */
export const guestButton = (screen: Screen) => banner(screen).getByRole('button', /^(الحساب|Account)$/);
/** The account button of the signed-in customer: of anybody, or of the one with this first name. */
export const accountButton = (screen: Screen, name = '.+') => banner(screen).getByRole('button', new RegExp(`^(حسابي: |My account: )${name}$`));

/** Opens the account list and presses the entry `name`, a page or «تسجيل الخروج». */
export async function fromAccount(screen: Screen, name: string) {
  const button = guestButton(screen).or(accountButton(screen));
  await button.tap();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const header = banner(screen);
  await header.getByRole('link', name, { exact: true }).or(header.getByRole('button', name, { exact: true })).tap();
}

/** Presses the language button. It carries the name of the language it changes to. */
export async function readIn(screen: Screen, language: 'ar' | 'en') {
  const [other, back] = language === 'en' ? ['English', 'العربية'] : ['العربية', 'English'];
  await banner(screen).getByRole('button', other, { exact: true }).tap();
  await expect(banner(screen).getByRole('button', back, { exact: true })).toBeVisible();
}

/** The entry of the account list that changes to this theme. */
export const themeEntry = (screen: Screen, theme: 'light' | 'dark') => banner(screen).getByRole('button', theme === 'dark' ? /^(الوضع الداكن|Dark theme)$/ : /^(الوضع الفاتح|Light theme)$/);
/** Changes the theme from the account list, and closes the list. */
export async function lookIn(screen: Screen, theme: 'light' | 'dark') {
  const button = guestButton(screen).or(accountButton(screen));
  await button.tap();
  await themeEntry(screen, theme).tap();
  await expect(themeEntry(screen, theme === 'dark' ? 'light' : 'dark')).toBeVisible();
  await button.tap();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
}

/** The cart: with this many products in it, or with any number. */
export const cartLink = (screen: Screen, count?: number) => banner(screen).getByRole('link', count === undefined ? /^(السلة|Cart)/ : count === 0 ? /^(السلة|Cart)$/ : new RegExp(`^(السلة، فيها ${count}|Cart, ${count} in it)$`));

/** Opens a page from the words of the header on a computer. All but the shop stand in one of the two lists. */
export async function goTo(screen: Screen, page: string) {
  const site = banner(screen).getByRole('navigation', /^(أقسام الموقع|Site)$/);
  const services = /^(طلب مخصص|الترميم|المنتج في غرفتك|Custom order|Repair|In your room)$/, about = /^(الفروع|من نحن|تواصل معنا|Branches|About us|Contact us)$/;
  if (services.test(page)) await site.getByRole('button', /^(خدماتنا|Services)$/).tap();
  if (about.test(page)) await site.getByRole('button', /^(تعرّف علينا|About)$/).tap();
  await site.getByRole('link', page, { exact: true }).tap();
}

/** Opens the menu of a phone and gives its sheet back. */
export async function openMenu(screen: Screen) {
  await banner(screen).getByRole('button', /^(القائمة|Menu)$/).tap();
  const sheet = screen.getByRole('dialog', /^(القائمة|Menu)$/);
  await expect(sheet).toBeVisible();
  return sheet;
}
