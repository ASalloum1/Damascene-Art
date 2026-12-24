import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { lines } from './support/note-box.ts';

// ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
// The lines and the height of both boxes are measured in checkout.e2e.ts: the model miscounts lines here.
test('the payment and notes boxes of the checkout on an Arabic phone', { tags: ['live-model'], session: 'customer', timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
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
      'In the white card headed طريقة الدفع, a tinted box holds the bold words الدفع عند الاستلام and a grey sentence under them, both clearly legible. Below it, the box labelled ملاحظات على الطلب (اختياري) shows the text سطر 1, سطر 2 and سطر 3, each whole and none cut off by the border. Then comes the gold button تأكيد الطلب. No text or box in this card overlaps another.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
