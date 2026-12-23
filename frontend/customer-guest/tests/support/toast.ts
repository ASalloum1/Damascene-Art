import { expect } from 'e2e';
import type { App, Screen } from 'e2e';

/**
 * The customer Toast (src/components/Toast.jsx) holding `text`. Toasts render in a portal
 * on document.body, outside <main>, so a test can tell an operation error (Toast) from a
 * field or load error (inside <main>) by where the text appears (#243 round 2).
 */
export function toast(screen: Screen, text: string) {
  return toasts(screen).filter({ hasText: text });
}

/** Every Toast now on the screen: a failure is an alert, a success or a hint is a status. */
export function toasts(screen: Screen) {
  const region = screen.getByRole('region', /^(الإشعارات|Notifications)$/);
  return region.getByRole('alert').or(region.getByRole('status'));
}

export const VISITOR_WISHLIST_TOAST = 'سجّل الدخول لتحفظ المنتجات في المفضلة.';

/**
 * Shows a real Toast for a visitor: the heart on a product card asks a signed-out customer to
 * sign in (src/hooks/useWishlist.js). Opens the search results for one product. Returns the Toast.
 */
export async function showVisitorWishlistToast(app: App, screen: Screen) {
  const main = screen.getByRole('main');
  await app.open('/search?q=Ceramic%20Vase');
  const card = main.getByRole('button', 'Ceramic Vase');
  await expect(card).toBeVisible({ timeout: 10_000 });
  // The card shows its heart on hover or focus; focus reaches it the same way a keyboard does.
  const heart = card.getByRole('button', 'إضافة للمفضلة');
  await expect(heart).toBeEnabled({ timeout: 10_000 });
  await heart.focus();
  await heart.tap();
  return toast(screen, VISITOR_WISHLIST_TOAST);
}
