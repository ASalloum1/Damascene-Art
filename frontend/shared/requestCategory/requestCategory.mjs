// The category field of the product request review (#326): where the reviewer's value starts,
// and what the decision sends. «غير مصنف» is the empty string, which survives a multipart body
// (null would be dropped) and reaches Laravel as null.

const hasSuggestion = (item) => Boolean(item?.proposal) && Object.prototype.hasOwnProperty.call(item.proposal, 'category_id');

/** The category a request suggests, or null for «غير مصنف» (also a category deleted since). */
export function suggestedCategory(item) {
  return item?.proposed_category ?? null;
}

/** Whether the request carries a category suggestion; an edit request without one keeps the product's. */
export function requestSuggestsCategory(item) {
  return item?.type !== 'modification' || hasSuggestion(item);
}

/** The picker value a review starts from: the suggestion, else the product's current category. */
export function requestCategoryStart(item) {
  const category = requestSuggestsCategory(item) ? suggestedCategory(item) : item?.product?.category ?? null;
  return category ? String(category.id) : '';
}

/** The approve payload part: an edit request sends a category only when suggested or changed. */
export function requestCategoryPayload(item, value) {
  if (item?.type === 'modification' && !hasSuggestion(item) && value === requestCategoryStart(item)) return {};
  return { category_id: value };
}

export const CATEGORY_FIELD_VARIANTS = ['A', 'B', 'C', 'D'];

/** Owner review of the field's designs (#326): `?categoryField=B|C|D`; anything else is A, the approved dialog. */
export function categoryFieldVariant(search) {
  const value = new URLSearchParams(search || '').get('categoryField')?.toUpperCase();
  return CATEGORY_FIELD_VARIANTS.includes(value) ? value : 'A';
}

/** A category as the picker names it, with «موقف» for an inactive one. */
export function categoryLabel(category, english) {
  if (!category) return english ? 'Uncategorized' : 'غير مصنف';
  return english && category.name_en?.trim() ? category.name_en.trim() : category.name;
}
