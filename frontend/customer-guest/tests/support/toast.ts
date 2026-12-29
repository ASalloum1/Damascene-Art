import { expect } from 'e2e';
import type { App, Screen } from 'e2e';

/**
 * The notice (src/parts/Toasts.tsx) holding `text`. The notices stand in a region of their own, outside <main>. What goes
 * wrong with a form or a button is said beside it instead: `trouble`.
 */
export function toast(screen: Screen, text: string) {
  return toasts(screen).filter({ hasText: text });
}

/** What went wrong, said on the page itself beside the button that was pressed (src/parts/Trouble.tsx). */
export function trouble(screen: Screen, text: string | RegExp) {
  return screen.getByRole('main').getByRole('alert').filter({ hasText: text });
}

/** Every notice now on the screen: a failure is an alert, a success or a hint is a status. */
export function toasts(screen: Screen) {
  const region = screen.getByRole('region', /^(الإشعارات|Notifications)$/);
  return region.getByRole('alert').or(region.getByRole('status'));
}

export const VISITOR_WISHLIST_TOAST = 'سجّل الدخول لتحفظ المنتجات في المفضلة.';

/**
 * Shows a real notice to a visitor: the heart of a product asks them to sign in, and opens the sign-in page
 * (src/account/useHeart.ts). Gives the notice back.
 */
export async function showVisitorWishlistToast(app: App, screen: Screen) {
  await app.open('/search?q=Ceramic%20Vase');
  const heart = screen.getByRole('main').getByRole('button', 'إضافة Ceramic Vase إلى المفضلة');
  await expect(heart).toBeEnabled({ timeout: 10_000 });
  await heart.tap();
  return toast(screen, VISITOR_WISHLIST_TOAST);
}
