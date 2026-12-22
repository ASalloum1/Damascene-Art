/** The word for an inactive category, as the request dialog's pill shows it. */
export const inactiveCategoryWord = (english) => (english ? 'Inactive' : 'موقف');

/** The mark staff pickers add after an inactive category, which stays selectable (#324). */
export const inactiveCategoryLabel = (english) => `(${inactiveCategoryWord(english)})`;
