import CategoryFieldB from './CategoryFieldB.jsx';
import CategoryFieldC from './CategoryFieldC.jsx';
import CategoryFieldD from './CategoryFieldD.jsx';
import CategoryName from './CategoryName.jsx';
import { suggestedCategory } from './requestCategory.mjs';
import styles from './RequestCategoryField.module.css';

// The #326 category field in the product request review. The dialog marks three places
// (`summary`, `fields`, `section`); each candidate design fills the places it uses. A renders
// nothing, so the approved dialog stays as it is.
const DESIGNS = {
  B: { fields: CategoryFieldB },
  C: { summary: CategoryFieldC },
  D: { section: CategoryFieldD },
};

/** A resolved or read-only request shows the category it carries in its summary; older requests carry none. */
function CategoryReadLine({ item, english }) {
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
 * `reviewing`: the reviewer is deciding a pending request; `editable`: the decision sets the card
 * (a new card or an edit). Linking keeps the existing card's category, so it shows nothing.
 */
export default function RequestCategoryField({ variant, placement, reviewing, editable, ...props }) {
  if (variant === 'A') return null;
  if (!reviewing) return placement === 'summary' ? <CategoryReadLine item={props.item} english={props.english} /> : null;
  if (!editable) return null;
  const Design = DESIGNS[variant]?.[placement];
  return Design ? <Design {...props} categories={withRequestCategories(props.categories, props.item)} /> : null;
}
