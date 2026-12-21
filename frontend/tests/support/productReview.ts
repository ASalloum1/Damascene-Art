// The English approval view is shared by Admin and the online manager.
export async function checkProposedCard({ browser, expect }) {
  const layout = await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!;
    const name = dialog.querySelector('input[aria-label="Product Name"]')!;
    const category = dialog.querySelector('[data-testid="category-picker-field"] [role="combobox"]')!;
    const limit = dialog.querySelector('input[name="max_quantity_per_order"]')!;
    const details = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Specifications"]')!;
    return {
      aligned: name.getBoundingClientRect().left === category.getBoundingClientRect().left,
      sameWidth: getComputedStyle(category).width === getComputedStyle(name).width,
      categoryFirst: Boolean(category.compareDocumentPosition(limit) & Node.DOCUMENT_POSITION_FOLLOWING),
      rows: details.rows,
      resize: getComputedStyle(details).resize,
    };
  });
  expect(layout).toEqual({ aligned: true, sameWidth: true, categoryFirst: true, rows: 1, resize: 'none' });
}
