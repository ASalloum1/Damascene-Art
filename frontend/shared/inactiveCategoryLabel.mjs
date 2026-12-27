/** The word for a category customers do not see, the same one on its switch and in the request dialog's pill (owner, 2026-12-27). */
export const inactiveCategoryWord = (english) => (english ? 'Hidden' : 'مخفي');

/** The mark staff pickers add after a hidden category, which stays selectable (#324). */
export const inactiveCategoryLabel = (english) => `(${inactiveCategoryWord(english)})`;
