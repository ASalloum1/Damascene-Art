import { categoryLabel, requestSuggestsCategory, suggestedCategory } from './requestCategory.mjs';
import styles from './RequestCategoryField.module.css';

// The #326 category field in the product request review. The dialog marks three places
// (`summary`, `fields`, `section`); each candidate design fills the places it uses. A renders
// nothing, so the approved dialog stays as it is.
const DESIGNS = {};

/** The suggested (pending, rejected) or approved category of a request, named as the picker names it. */
export function CategoryName({ category, english }) {
  return (
    <span className={styles.name}>
      <bdi>{categoryLabel(category, english)}</bdi>
      {category?.is_active === false ? <span className={styles.inactive}>{english ? 'Inactive' : 'موقف'}</span> : null}
    </span>
  );
}

/** A resolved or read-only request shows the category it carries in its summary. */
function CategoryReadLine({ item, english }) {
  if (!requestSuggestsCategory(item) || item.status === 'linked') return null;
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

export default function RequestCategoryField({ variant, placement, reviewing, ...props }) {
  if (variant === 'A') return null;
  if (!reviewing) return placement === 'summary' ? <CategoryReadLine item={props.item} english={props.english} /> : null;
  const Design = DESIGNS[variant]?.[placement];
  return Design ? <Design {...props} categories={withRequestCategories(props.categories, props.item)} /> : null;
}
