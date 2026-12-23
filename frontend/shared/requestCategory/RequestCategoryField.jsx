import { RotateCcw } from 'lucide-react';
import CategoryPickerField from '../CategoryPickerField.jsx';
import CategoryName from './CategoryName.jsx';
import { isEditRequest, requestCategoryStart, requestChangesCategory, requestSuggestsCategory, suggestedCategory } from './requestCategory.mjs';
import styles from './RequestCategoryField.module.css';

/**
 * A resolved or read-only request shows the category it carries in its summary. Older requests
 * carry none, and a suggestion deleted since is none either.
 */
export function RequestCategoryLine({ item, english }) {
  if (!requestSuggestsCategory(item) || item.status === 'linked') return null;
  // A pending edit that keeps the card's category suggests no change.
  if (item.status === 'pending' && !requestChangesCategory(item)) return null;
  const approved = item.status === 'approved';
  return (
    <p className={styles.readLine}>
      {approved ? (english ? 'Category' : 'التصنيف') : (english ? 'Suggested category' : 'التصنيف المقترح')}: <CategoryName category={suggestedCategory(item)} english={english} />
    </p>
  );
}

/** The picker keeps the suggested and current categories selectable even if the list failed to load. */
function withRequestCategories(categories, item) {
  const known = new Set(categories.map((category) => String(category.id)));
  const extra = [item.proposed_category, item.product?.category]
    .filter((category) => category && !known.has(String(category.id)) && known.add(String(category.id)));
  return extra.length ? [...categories, ...extra] : categories;
}

/**
 * The #326 category field of the review's card details, shown while the reviewer approves a new
 * card or an edit: one more editable field, prefilled with the branch suggestion. The line on the
 * hint's row says where the value came from and restores it once the reviewer changes it.
 * Linking keeps the existing card's category, so the dialog renders no field then.
 */
export default function RequestCategoryField({ categories, item, value, onChange, error, english, theme }) {
  const start = requestCategoryStart(item);
  // An edit request whose suggestion is the card's current category reads as «no change».
  const suggests = requestChangesCategory(item);
  const editRequest = isEditRequest(item);
  // A new card without a suggestion starts at «غير مصنف», which the picker's clear button restores.
  const restorable = suggests || editRequest;
  let source = english ? 'The branch suggested no category' : 'لم يقترح الفرع تصنيفاً';
  if (suggests) source = <>{english ? 'Branch suggestion' : 'اقتراح الفرع'}: <CategoryName category={suggestedCategory(item)} english={english} /></>;
  else if (editRequest) source = english ? 'The branch suggested no category change' : 'لم يقترح الفرع تغيير التصنيف';
  const origin = (
    <p className={styles.origin}>
      {editRequest ? <>{english ? 'Current' : 'الحالي'}: <CategoryName category={item.product?.category ?? null} english={english} />{' · '}</> : null}
      {source}
      {restorable && value !== start ? <button type="button" className={styles.restore} onClick={() => onChange(start)}>
        <RotateCcw size={13} aria-hidden="true" />
        {suggests
          ? (english ? 'Restore the suggestion' : 'استعادة اقتراح الفرع')
          : (english ? 'Restore the current category' : 'استعادة التصنيف الحالي')}
      </button> : null}
    </p>
  );

  return (
    <div className={styles.field}>
      <CategoryPickerField categories={withRequestCategories(categories, item)} value={value} onChange={onChange} error={error} english={english} theme={theme} hintAside={origin} />
    </div>
  );
}
