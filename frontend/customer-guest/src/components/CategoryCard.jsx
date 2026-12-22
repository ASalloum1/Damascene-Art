import { productCount } from '../pages/customerAccount/orders/orderCopy.js';
import { useAccountLanguage } from '../pages/customerAccount/format.js';
import styles from './CategoryCard.module.css';

export function CategoryCard({ name, icon: Icon, count, onClick }) {
  const { lang } = useAccountLanguage();
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick?.();
    }
  };

  return (
    <article
      className={styles.card}
      onClick={onClick}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="button"
      aria-label={name}
    >
      {Icon ? (
        <Icon size={44} className={styles.icon} />
      ) : null}
      <p className={styles.name}><bdi>{name}</bdi></p>
      {count !== undefined && count !== null ? (
        <p className={styles.count}>{productCount(count, lang)}</p>
      ) : null}
    </article>
  );
}

export default CategoryCard;
