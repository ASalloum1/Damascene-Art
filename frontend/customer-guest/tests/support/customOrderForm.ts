import { expect } from 'e2e';
import type { Locator, Screen } from 'e2e';
import type { Browser } from '@e2e-dev/web';

// Steps through the form of a custom order or a wholesale request (src/wish/). `main` is the page's main landmark, in
// Arabic; English runs name their own controls. Each step has a name, on the button that leads to it and in the
// review, and a question as its heading.

const QUESTIONS: Record<string, string> = {
  'نوع الطلب': 'ماذا تريد أن تطلب؟',
  'المنتج': 'ماذا نصنع لك؟',
  'ماذا تحتاج؟': 'ماذا تحتاج؟',
  'الجهة والتسليم': 'لمن الطلب، وأين نسلّمه؟',
  'الميزانية والصورة': 'ما ميزانيتك تقريباً؟',
  'الميزانية والملاحظات': 'ما ميزانيتك تقريباً؟',
  'مراجعة وإرسال': 'راجع طلبك ثم أرسله',
};

/** The heading of the step called `name`. */
export const stepHeading = (main: Locator, name: string) => main.getByRole('heading', QUESTIONS[name], { level: 1 });

/** Step 1: one product, as the customer describes it. The press goes straight on to the product. */
export async function chooseCustomOrder(main: Locator) {
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /واحد كما تصفه/).tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
}

/** Step 1: many, for an organization (#259). */
export async function chooseWholesaleRequest(main: Locator) {
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /كمية لمؤسستك/).tap();
  await expect(stepHeading(main, 'ماذا تحتاج؟')).toBeVisible();
}

/** Product `n` of the request, from 1. */
export const requestLine = (main: Locator, n: number) => main.getByRole('group', `المنتج ${n}`, { exact: true });
/** The button of a product: it opens the shop's products, and holds the chosen one. */
export const productButton = (main: Locator, n: number) => requestLine(main, n).getByRole('button', /(منتجاً يشبهه|منتجاً من المتجر|غيّر المنتج)$/);
/** The words about a product: what to change on it, or what to make. */
export const wishField = (main: Locator, n: number) => requestLine(main, n).getByRole('textbox', /^(صِف ما تحتاجه|أو صِف ما تحتاجه|ماذا نغيّر فيه؟|ملاحظة على هذا المنتج)/);
export const quantityField = (main: Locator, n: number) => requestLine(main, n).getByRole('textbox', 'الكمية', { exact: true });

/** Chooses a product of the shop by its name, or «أخرى», for product `n` in the list of the shop's products. */
export async function pickProduct(screen: Screen, main: Locator, n: number, product: string) {
  await productButton(main, n).tap();
  const dialog = screen.getByRole('dialog', 'من أي منتج نبدأ؟');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole('button').filter({ hasText: product }).first().tap();
  await expect(dialog).toHaveCount(0);
}

export const describeLine = (main: Locator, n: number, text: string) => wishField(main, n).fill(text);
export const setQuantity = (main: Locator, n: number, quantity: string) => quantityField(main, n).fill(quantity);

/** Presses «التالي» and nothing more: the step may refuse. */
export const pressNext = (main: Locator) => main.getByRole('button', /^التالي: /).tap();
/** On to the step called `stepName`, which the button names. */
export async function next(main: Locator, stepName: string) {
  await main.getByRole('button', `التالي: ${stepName}`, { exact: true }).tap();
  await expect(stepHeading(main, stepName)).toBeVisible();
}

/** A product that the customer describes, then on to the budget. */
export async function fillOtherLineAndContinue(main: Locator, description: string) {
  await describeLine(main, 1, description);
  await next(main, 'الميزانية والصورة');
}

export const budgetField = (main: Locator) => main.getByRole('textbox', /^الميزانية التقريبية \(\$\)/);
/** One answer of the review, by its name: «المنتج 1», «الميزانية التقريبية». */
export const reviewed = (browser: Browser, name: string) => browser.locator('main .wr-check > div').filter({ has: browser.locator('dt').filter({ hasText: new RegExp(`^${name}$`) }) });
