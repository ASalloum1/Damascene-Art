// How a test finds its way on the reviews page of the two staff apps (#404), in Arabic.

const KIND = { product: /^تقييمات المنتجات/, store: /^تقييمات خدمة المتجر/ };

/** The two kinds of review stand apart; the page opens on product reviews. */
export const showKind = (main, kind) => main.getByRole('tab', KIND[kind]).tap();

/** The row of one review, found by its words or its customer. */
export const reviewRow = (queue, text) => queue.getByRole('row').filter({ hasText: text });

/** Opens a review beside the list, and gives its panel with the part a test asks for. */
export async function openReview(screen, queue, text) {
  await reviewRow(queue, text).getByRole('button').first().tap();
  return screen.getByTestId('review-panel');
}

export const publish = (part) => part.getByRole('button', /^نشر تقييم/).tap();

/** Hiding asks for its reason, and the reason hides. `part` is the row or the panel. */
export async function hide(screen, part, reason) {
  await part.getByRole('button', /^إخفاء تقييم/).tap();
  await screen.getByRole('menuitem', new RegExp(`^${reason}`)).tap();
}
