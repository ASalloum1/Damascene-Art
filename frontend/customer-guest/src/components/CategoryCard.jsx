import { productCount } from '../pages/customerAccount/orders/orderCopy.js';
import { useAccountLanguage } from '../pages/customerAccount/format.js';
import { PolicyLink } from './PolicyLink.jsx';
import { Skeleton } from './Skeleton.jsx';
import styles from './CategoryCard.module.css';

/** One category. Its name is the link to the category page, stretched over the whole card. */
export function CategoryCard({ id, name, icon: Icon, count, onNavigate }) {
  const { lang } = useAccountLanguage();

  return (
    <article className={styles.card}>
      {Icon ? (
        <Icon size={44} className={styles.icon} aria-hidden="true" />
      ) : null}
      <p className={styles.name}>
        <PolicyLink page="category" params={{ categoryId: id, categoryName: name }} onNavigate={onNavigate} className={styles.link}>
          <bdi>{name}</bdi>
        </PolicyLink>
      </p>
      {count !== undefined && count !== null ? (
        <p className={styles.count}>{productCount(count, lang)}</p>
      ) : null}
    </article>
  );
}

export default CategoryCard;
