// The English approval view is shared by Admin and the online manager.
export async function checkProposedCard({ browser, expect }) {
  const layout = await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!;
    const name = dialog.querySelector('input[name="name"]')!;
    const price = dialog.querySelector('input[name="price"]')!;
    const category = dialog.querySelector('[data-testid="category-picker-field"] [role="combobox"]')!;
    const limit = dialog.querySelector('input[name="max_quantity_per_order"]')!;
    const details = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Specifications"]')!;
    return {
      priceDirection: price.getAttribute('dir'),
      priceWidth: price.getBoundingClientRect().width === details.getBoundingClientRect().width,
      aligned: name.getBoundingClientRect().left === category.getBoundingClientRect().left,
      sameWidth: getComputedStyle(category).width === getComputedStyle(name).width,
      categoryFirst: Boolean(category.compareDocumentPosition(limit) & Node.DOCUMENT_POSITION_FOLLOWING),
      rows: details.rows,
      resize: getComputedStyle(details).resize,
    };
  });
  expect(layout).toEqual({ priceDirection: 'ltr', priceWidth: true, aligned: true, sameWidth: true, categoryFirst: true, rows: 1, resize: 'none' });
}
