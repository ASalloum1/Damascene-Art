import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { lines } from './support/note-box.ts';

// ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
test('the payment and notes boxes read easily on an Arabic phone', { tags: ['live-model'], session: 'customer', timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Wooden Box');
    await saveLook(browser, 'ar', 'light');
    await app.open('/checkout');
    await main.getByLabel('ملاحظات على الطلب (اختياري)').fill(lines(3));
    await expect(main.getByText('الدفع عند الاستلام', { exact: true })).toBeVisible();
    await browser.evaluate(() => document.querySelector('main [data-stripe-mount-target]')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await agent.assert(
      'The white card headed طريقة الدفع holds two boxes. In the first, tinted box the bold words الدفع عند الاستلام stand alone on the first line, with nothing after them on that line, and the sentence تدفع ثمن طلبك نقداً عند وصوله إليك. starts on the line under them. The second box, labelled ملاحظات على الطلب (اختياري), shows three short lines of text, سطر 1, سطر 2 and سطر 3, all three whole and inside its border. The gold button تأكيد الطلب follows and covers neither box.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
