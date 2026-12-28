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
