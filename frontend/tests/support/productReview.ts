// The English approval view is shared by Admin and the online manager.
export async function checkProposedCard({ browser, expect }) {
  const layout = await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!;
    const name = dialog.querySelector('input[name="name"]')!;
    const price = dialog.querySelector('input[name="price"]')!;
    const category = dialog.querySelector('[data-testid="category-picker-field"] [role="combobox"]')!;
    const limit = dialog.querySelector('input[name="max_quantity_per_order"]')!;
    const details = dialog.querySelector<HTMLTextAreaElement>('textarea[name="details"]')!;
    const edges = (...fields: Element[]) => {
      const boxes = fields.map((field) => field.getBoundingClientRect());
      return [Math.round(Math.min(...boxes.map((box) => box.left))), Math.round(Math.max(...boxes.map((box) => box.right)))].join('-');
    };
    const detailsEn = dialog.querySelector('textarea[name="details_en"]')!;
    return {
      priceDirection: price.getAttribute('dir'),
      // The price is as wide as both descriptions together, and the columns below it follow those above.
      priceWidth: edges(price) === edges(details, detailsEn),
      columns: edges(details) === edges(name) && edges(detailsEn) === edges(dialog.querySelector('input[name="name_en"]')!),
      aligned: name.getBoundingClientRect().left === category.getBoundingClientRect().left,
      sameWidth: getComputedStyle(category).width === getComputedStyle(name).width,
      categoryFirst: Boolean(category.compareDocumentPosition(limit) & Node.DOCUMENT_POSITION_FOLLOWING),
      rows: details.rows,
      resize: getComputedStyle(details).resize,
    };
  });
  expect(layout).toEqual({ priceDirection: 'ltr', priceWidth: true, columns: true, aligned: true, sameWidth: true, categoryFirst: true, rows: 1, resize: 'none' });
}
