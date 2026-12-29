import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { confirmButton, stepTitle } from './support/checkout.ts';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { lines } from './support/note-box.ts';

// ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
// The lines and the height of the note are measured in checkout.e2e.ts: the model miscounts lines here.
test('the checkout reads clearly on an Arabic phone', { tags: ['live-model'], session: 'customer', timeout: 240_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Wooden Box');
    await saveLook(browser, 'ar', 'light');
    await app.open('/checkout');
    await main.getByRole('button', 'غيّر المستلم أو أضف ملاحظة').tap({ timeout: 10_000 });
    await expect(stepTitle(screen, 'من يستلم الطلب؟')).toBeVisible();
    const note = main.getByLabel('ملاحظات على الطلب (اختياري)');
    await note.fill(lines(3));
    await browser.evaluate(() => { document.querySelector('main textarea')!.scrollIntoView({ block: 'center', behavior: 'instant' }); return null; });
    await agent.assert(
      'Under the label ملاحظات على الطلب (اختياري) stands a box with the text سطر 1, سطر 2 and سطر 3, each whole and none cut off by the border of the box. Below the box comes the filled button تابع إلى مراجعة الطلب, its label whole. The label, the box, its hint and the button do not overlap.',
      { vision: 'only', timeout: 120_000 },
    );

    await main.getByRole('button', 'تابع إلى مراجعة الطلب').tap();
    await expect(confirmButton(screen)).toBeVisible();
    await expect(main.getByText(/^الدفع عند الاستلام: لا تدفع شيئاً الآن\./)).toBeVisible();
    await browser.evaluate(() => { document.querySelector('main .bill-total')!.scrollIntoView({ block: 'center', behavior: 'instant' }); return null; });
    // The words of the payment paragraph are read by the locator above; the model judges the look only.
    await agent.assert(
      'Above the filled button تأكيد الطلب, the bill ends with a row that shows the word المجموع and an amount in dollars, and between that row and the button stand two short Arabic paragraphs. The words of the row, of both paragraphs and of the button are clearly legible against what lies behind them. The row, the paragraphs and the button do not overlap, and no word is cut off.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
