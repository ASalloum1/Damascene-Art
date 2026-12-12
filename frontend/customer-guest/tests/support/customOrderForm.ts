import { expect } from 'e2e';

// Steps through the stepped custom-order form (#258, ported from prototype #244 design C)
// on `main`, the page's main landmark. Arabic labels; English runs pass their own.

/** The current step's heading, as «الخطوة n من 4: name». */
export function stepHeading(main, name: string | RegExp) {
  return main.getByRole('heading', name instanceof RegExp ? name : new RegExp(`${name}$`));
}

/** Step 1: the «منتج بمواصفاتك» card moves straight to the product step. */
export async function chooseCustomOrder(main) {
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^منتج بمواصفاتك/).tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
}

/** Line `n` (1-based) of the product step. */
export function requestLine(main, n: number) {
  return main.getByRole('listitem').filter({ hasText: `السطر ${n}` });
}

/** Picks a catalog product (by its name) or «أخرى» on line `n` through the product list. */
export async function pickProduct(screen, main, n: number, product: string | 'أخرى') {
  await requestLine(main, n).getByRole('button', /^المنتج/).tap();
  const dialog = screen.getByRole('dialog', 'اختر منتجاً');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('button', new RegExp(`^${product}`)).first().tap();
  await expect(dialog).toHaveCount(0);
}

export async function describeLine(main, n: number, text: string) {
  await requestLine(main, n).getByLabel('صِف ما تحتاجه').fill(text);
}

export async function next(main, stepName: string) {
  await main.getByRole('button', 'التالي').tap();
  await expect(stepHeading(main, stepName)).toBeVisible();
}

/** One «أخرى» line with a description, then on to «الميزانية والصورة». */
export async function fillOtherLineAndContinue(screen, main, description: string) {
  await pickProduct(screen, main, 1, 'أخرى');
  await describeLine(main, 1, description);
  await next(main, 'الميزانية والصورة');
}

/** Step 1: the «كميات لجهة أو شركة» card moves straight to the wholesale lines (#259). */
export async function chooseWholesaleRequest(main) {
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^كميات لجهة أو شركة/).tap();
  await expect(stepHeading(main, 'ماذا تحتاج؟')).toBeVisible();
}

/** A wholesale line's text, labelled «ملاحظة على هذا السطر». */
export async function noteLine(main, n: number, text: string) {
  await requestLine(main, n).getByLabel('ملاحظة على هذا السطر').fill(text);
}

/** Types a quantity into line `n` (the stepper's minus stops at the minimum). */
export async function setQuantity(main, n: number, quantity: string) {
  await requestLine(main, n).getByLabel('الكمية').fill(quantity);
}
