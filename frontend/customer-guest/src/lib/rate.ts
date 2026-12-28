/** An average of stars as the product's own page says it (CustomerReviewService): with one decimal, and none for a whole number. */
export const averageOf = (rate: number) => Math.round(rate * 10 + 1e-9) / 10;
