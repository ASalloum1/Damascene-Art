import { Heart, Eye, ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { useWishlistToggle } from '../hooks/useWishlist.js';
import { Badge } from './Badge.jsx';
import { StarRating } from './StarRating.jsx';
import { Skeleton } from './Skeleton.jsx';
import styles from './ProductCard.module.css';

function getBadgeVariant(badgeText) {
  if (!badgeText) return 'primary';
  if (badgeText.includes('خصم')) return 'sale';
  if (badgeText.includes('جديد')) return 'new';
  return 'primary';
}

// TODO(routing): convert article[role="button"] to <a href> once a URL contract
// for product detail pages exists. Tracks audit 2.4 row 4.
export function ProductCard({ product, onNavigate, onQuickView, english = false }) {
  const { id, name, cat, category, price, oldPrice, originalPrice, rating, reviews, badge, image } = product;
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const wishlist = useWishlistToggle(id);

  const handleNavigate = () => onNavigate?.(id);

  const handleKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onNavigate?.(id);
    }
  };

  const stop = (e) => {
    e.stopPropagation();
  };

  return (
    <article
      className={styles.card}
      onClick={handleNavigate}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="button"
      aria-label={name}
    >
      <div className={styles.imageArea}>
        {image && !imageError ? (
          <>
            {!imageLoaded ? (
              <div className={styles.skeletonWrap}>
                <Skeleton variant="image" />
              </div>
            ) : null}
            <img
              src={image}
              alt={name}
              className={styles.productImage}
              loading="lazy"
              decoding="async"
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageError(true)}
            />
          </>
        ) : (
          <ImageIcon size={48} className={styles.imagePlaceholder} />
        )}

        {badge ? (
          <div className={styles.badgeOverlay}>
            <Badge text={badge} variant={getBadgeVariant(badge)} />
          </div>
        ) : null}

        <div className={styles.quickActions} aria-hidden={false}>
          <button
            type="button"
            className={styles.quickBtn}
            aria-label={english ? 'Add to wishlist' : 'إضافة للمفضلة'}
            aria-pressed={wishlist.saved}
            disabled={wishlist.busy}
            onClick={(e) => {
              stop(e);
              void wishlist.toggle();
            }}
          >
            <Heart size={16} strokeWidth={1.8} fill={wishlist.saved ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={styles.quickBtn}
            aria-label={english ? 'Quick view' : 'معاينة سريعة'}
            onClick={(e) => {
              stop(e);
              if (onQuickView) onQuickView(id);
              else onNavigate?.(id);
            }}
          >
            <Eye size={16} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div className={styles.body}>
        <p className={styles.category}><bdi>{cat || category}</bdi></p>
        <h3 className={styles.name}><bdi>{name}</bdi></h3>

        <div className={styles.stars}>
          <StarRating language={english ? 'en' : 'ar'} rating={rating} reviewCount={reviews} size="sm" />
        </div>

        <div className={styles.priceRow}>
          <div className={styles.priceGroup}>
            <span className={styles.price}>{price} $</span>
            {oldPrice || originalPrice ? (
              <span className={styles.oldPrice}>{oldPrice || originalPrice} $</span>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
