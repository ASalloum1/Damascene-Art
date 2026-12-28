import type { Screen } from 'e2e';
import { expect } from 'e2e';
import { fillAddress } from './address.ts';

// The three steps of /checkout in Arabic (src/buy/Checkout.tsx): where the order goes, who receives it, the look over it.
// Somebody whose address and phone are known starts at the third.

const main = (screen: Screen) => screen.getByRole('main');
/** The title of the step that is open. */
export const stepTitle = (screen: Screen, title: 'أين نوصل طلبك؟' | 'من يستلم الطلب؟' | 'راجع طلبك وأكّده') => main(screen).getByRole('heading', title, { level: 2 });
export const confirmButton = (screen: Screen) => main(screen).getByRole('button', 'تأكيد الطلب', { exact: true });

/** The first step for somebody without a saved address: writes one, which the account keeps, and goes on. */
export async function writeFirstAddress(screen: Screen, address?: Parameters<typeof fillAddress>[1]) {
  await expect(stepTitle(screen, 'أين نوصل طلبك؟')).toBeVisible({ timeout: 10_000 });
  await fillAddress(screen, address);
  await main(screen).getByRole('button', 'احفظ العنوان وتابع').tap();
}

/** Confirms the order of the open third step and waits for the page that thanks for it. */
export async function confirmOrder(screen: Screen) {
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  await confirmButton(screen).tap();
  await expect(orderPlaced(screen)).toBeVisible({ timeout: 10_000 });
}

/** The words of the page after an order. The number of the order stands beside them. */
export const orderPlaced = (screen: Screen) => main(screen).getByRole('status').filter({ hasText: 'شكراً لك! تم تأكيد طلبك' });
