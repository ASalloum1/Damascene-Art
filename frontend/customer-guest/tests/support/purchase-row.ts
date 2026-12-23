import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';

export async function checkPurchaseRow(browser: Browser, label: string, english: boolean) {
  // The short label starts where the row is narrower than 312: a 343px screen with 16px margins.
  for (const width of [390, 360, 344, 343, 320]) {
    await browser.setViewport({ width, height: 844 });
    const row = await browser.evaluate(async (name: string) => {
      await document.fonts.ready;
      const favorite = document.querySelector<HTMLElement>(`main button[aria-label="${name}"]`)!;
      const cart = favorite.previousElementSibling!;
      const box = favorite.getBoundingClientRect();
      return {
        rowWidth: favorite.parentElement!.clientWidth,
        sameLine: box.top === cart.getBoundingClientRect().top,
        fits: [cart, favorite, favorite.parentElement!, document.documentElement].every((el) => el.scrollWidth <= el.clientWidth),
        headerFits: [...document.querySelectorAll('header[role="banner"] :is(a, button)')].every((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth;
        }),
        heights: [cart.getBoundingClientRect().height, box.height, favorite.parentElement!.clientHeight],
        fonts: [getComputedStyle(cart).fontSize, getComputedStyle(favorite).fontSize],
        label: favorite.innerText.trim(),
      };
    }, label);
    expect.soft(row).toEqual({
      rowWidth: width - 32, sameLine: true, fits: true, headerFits: true,
      heights: [46, 46, 46], fonts: ['15px', '15px'],
      label: width < 344 ? (english ? 'Wishlist' : 'المفضلة') : label,
    });
  }
}
