import { displayCategoryName } from '../displayCategoryName.mjs';
import { inactiveCategoryLabel } from '../inactiveCategoryLabel.mjs';
import styles from './CategoryName.module.css';

/** A category named as the picker names it, with the picker's inactive mark in a staff pill. */
export default function CategoryName({ category, english }) {
  return (
    <span className={styles.name}>
      <bdi>{displayCategoryName(category, english)}</bdi>
      {category?.is_active === false ? <span className={styles.inactive}>{inactiveCategoryLabel(english)}</span> : null}
    </span>
  );
}
