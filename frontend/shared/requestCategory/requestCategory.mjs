// The category field of the product request review (#326): where the reviewer's value starts,
// and what the decision sends. «غير مصنف» is the empty string, which survives a multipart body
// (null would be dropped) and reaches Laravel as null.

/** Whether the request edits an existing card. */
export const isEditRequest = (item) => item?.type === 'modification';

/** Whether the branch sent a category with the request; older requests carry no `category_id` key. */
const hasSuggestion = (item) => Boolean(item?.proposal) && Object.prototype.hasOwnProperty.call(item.proposal, 'category_id');

/** The category a request suggests, or null for «غير مصنف» (also a category deleted since). */
export function suggestedCategory(item) {
  return item?.proposed_category ?? null;
}

/**
 * Whether the request suggests a category: the branch sent one (possibly «غير مصنف») and it
 * still exists. A category deleted since counts as no suggestion, as the server treats it.
 */
export function requestSuggestsCategory(item) {
  const deleted = item?.proposal?.category_id != null && !suggestedCategory(item);
  return hasSuggestion(item) && !deleted;
}

/**
 * Whether the request proposes a category the card does not have: any suggestion on an addition,
 * and on an edit request only one that differs from the product's current category. A pending edit
 * whose suggestion matches the card reads as «no category change».
 */
export function requestChangesCategory(item) {
  if (!requestSuggestsCategory(item)) return false;
  if (!isEditRequest(item)) return true;
  return (suggestedCategory(item)?.id ?? null) !== (item?.product?.category?.id ?? null);
}

/** The picker value a review starts from: the suggestion, else an edited card's current category, else «غير مصنف». */
export function requestCategoryStart(item) {
  let category = null;
  if (requestSuggestsCategory(item)) category = suggestedCategory(item);
  else if (isEditRequest(item)) category = item?.product?.category ?? null;
  return category ? String(category.id) : '';
}

/** The approve payload part: an edit request sends a category only when it proposes or the reviewer makes a change. */
export function requestCategoryPayload(item, value) {
  if (isEditRequest(item) && !requestChangesCategory(item) && value === requestCategoryStart(item)) return {};
  return { category_id: value };
}
