import { categoryLabel } from './requestCategory.mjs';
import styles from './RequestCategoryField.module.css';

/** A category named as the picker names it, with «موقف» for an inactive one. */
export default function CategoryName({ category, english }) {
  return (
    <span className={styles.name}>
      <bdi>{categoryLabel(category, english)}</bdi>
      {category?.is_active === false ? <span className={styles.inactive}>{english ? 'Inactive' : 'موقف'}</span> : null}
    </span>
  );
}
