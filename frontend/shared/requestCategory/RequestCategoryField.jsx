import CategoryFieldB from './CategoryFieldB.jsx';
import CategoryName from './CategoryName.jsx';
import { suggestedCategory } from './requestCategory.mjs';
import styles from './RequestCategoryField.module.css';

/** A resolved or read-only request shows the category it carries in its summary; older requests carry none. */
export function RequestCategoryLine({ item, english }) {
  const carries = Boolean(item.proposal) && Object.prototype.hasOwnProperty.call(item.proposal, 'category_id');
  if (!carries || item.status === 'linked') return null;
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
 * card or an edit. Linking keeps the existing card's category, so the dialog renders no field then.
 */
export default function RequestCategoryField({ categories, item, ...props }) {
  return <CategoryFieldB {...props} item={item} categories={withRequestCategories(categories, item)} />;
}
