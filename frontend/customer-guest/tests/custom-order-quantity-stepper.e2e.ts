import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { chooseWholesaleRequest, pickProduct } from './support/customOrderForm.ts';

// #245 (owner, 12 Dec 2026): in a wholesale line, the quantity box beside «المنتج» grows with
// it. Once a product is chosen the product box grows (thumbnail and name), and the quantity
// box takes the same height, its − / number / + still centred. With no product both keep
// their height; on a phone, where the two stack, the quantity box keeps its own height.

const FORMS = [
  // The form lists the seeded catalog; prototype C its own sample products.
  { name: 'the form', path: '/custom-order', product: 'Mosaic Mirror' },
  { name: 'prototype form C', path: '/custom-order?variant=C', product: 'مرآة فسيفساء' },
];

/** Line 1's product box, quantity box and its parts, as laid out. */
async function lineBoxes(browser) {
  return browser.evaluate(() => {
    const line = document.querySelector('li[data-line]');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, height: Math.round(r.height * 100) / 100 };
    };
    const input = line.querySelector('input[inputmode="numeric"]');
    const stepper = input.parentElement;
    const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    const stepperMiddle = middle(stepper);
    return {
      product: rect(line.querySelector('[class*="productButton"]')),
      stepper: rect(stepper),
      quantityLabel: rect(line.querySelector(`label[for="${input.id}"]`)),
      // How far each part's middle is from the quantity box's middle.
      parts: [...stepper.querySelectorAll('button svg'), input].map((el) => Math.round((middle(el) - stepperMiddle) * 100) / 100),
    };
  });
}

for (const form of FORMS) {
  test(`${form.name}: the quantity box takes the product box's height once a product is chosen`, { session: 'customer' }, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1280, height: 900 });
    await app.open(form.path);
    const main = screen.getByRole('main');
    await chooseWholesaleRequest(main);

    // Prototype C ignores a press on the step for a moment after it opens (a double click's
    // second press on the type card); wait that moment out.
    await new Promise((resolve) => { setTimeout(resolve, 800); });
    const empty = await lineBoxes(browser);
    console.log(`${form.name}, no product:`, JSON.stringify(empty));
    expect(empty.stepper.height).toBeLessThanOrEqual(44);
    expect(empty.product.height).toBeLessThanOrEqual(44);

    await pickProduct(screen, main, 1, form.product);
    const chosen = await lineBoxes(browser);
    console.log(`${form.name}, product chosen:`, JSON.stringify(chosen));
    expect(chosen.product.height).toBeGreaterThan(empty.product.height + 4);
    expect(Math.abs(chosen.stepper.top - chosen.product.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(chosen.stepper.bottom - chosen.product.bottom)).toBeLessThanOrEqual(1);
    for (const offset of chosen.parts) expect(Math.abs(offset)).toBeLessThanOrEqual(1);

    // A phone stacks the two: the quantity box keeps its own height.
    await browser.setViewport({ width: 390, height: 844 });
    const phone = await lineBoxes(browser);
    console.log(`${form.name}, phone:`, JSON.stringify(phone));
    expect(phone.stepper.top).toBeGreaterThan(phone.product.bottom);
    // Stacked, the quantity field keeps the line's gap (--space-3, 12px) below the product box.
    expect(phone.quantityLabel.top - phone.product.bottom).toBeGreaterThanOrEqual(11.5);
    expect(phone.stepper.height).toBeLessThanOrEqual(44);
  });
}
