import { Stars } from './reviews/ReviewParts.jsx';
import styles from './StarRating.module.css';

export function StarRating({ rating, reviewCount, size = 'md', language = 'ar' }) {
  const iconSize = size === 'sm' ? 14 : 18;

  return (
    <div className={styles.container}>
      <Stars rating={rating} size={iconSize} english={language === 'en'} />

      {reviewCount !== undefined ? (
        <span className={styles.count}>({reviewCount})</span>
      ) : null}
    </div>
  );
}

export default StarRating;
