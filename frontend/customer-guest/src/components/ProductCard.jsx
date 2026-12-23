import { formatCurrency } from '../utils/currency.js';
import { Heart, ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { useWishlistToggle } from '../hooks/useWishlist.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { categoryLabel } from '../api/catalogApi.js';
import { soldOutCopy } from '../utils/soldOutCopy.js';
import { Badge } from './Badge.jsx';
import { PolicyLink } from './PolicyLink.jsx';
import { StarRating } from './StarRating.jsx';
import { Skeleton } from './Skeleton.jsx';
import styles from './ProductCard.module.css';

function getBadgeVariant(badgeText) {
  if (!badgeText) return 'primary';
  if (badgeText.includes('خصم')) return 'sale';
  if (badgeText.includes('جديد')) return 'new';
  return 'primary';
}

/**
 * One product. Its name is the link to the product page, stretched over the whole card, so the
 * card opens in a new tab like any link; only the heart sits above it.
 */
export function ProductCard({ product, onNavigate }) {
  const { id, cat, category, price, oldPrice, originalPrice, rating, reviews, image } = product;
  const english = useAuthPreferences().preferences.language === 'en';
  // A sold-out product shows no price and cannot be saved to the wishlist (#375).
  const soldOut = product.inStock === false;
  const badge = soldOut ? soldOutCopy[english ? 'en' : 'ar'].badge : product.badge;
  const name = (english && product.englishName) || product.name; // ADR 0038
  const categoryName = categoryLabel({ name: cat || category, englishName: product.catEnglish }, english); // #327
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const wishlist = useWishlistToggle(id);

  const heartLabel = english
    ? (wishlist.saved ? `Remove ${name} from your wishlist` : `Add ${name} to your wishlist`)
    : (wishlist.saved ? `إزالة ${name} من المفضلة` : `إضافة ${name} إلى المفضلة`);

  return (
    <article className={styles.card}>
      {/* The body comes first, so the keyboard and a screen reader meet the name before the heart. */}
      <div className={styles.body}>
        <p className={styles.category}><bdi>{categoryName}</bdi></p>
        <h3 className={styles.name}>
          <PolicyLink page="product" params={{ productId: id }} onNavigate={() => onNavigate?.(id)} className={styles.link}>
            <bdi>{name}</bdi>
            {soldOut ? <span className="visually-hidden"> ({badge})</span> : null}
          </PolicyLink>
        </h3>

        <div className={styles.stars}>
          <StarRating language={english ? 'en' : 'ar'} rating={rating} reviewCount={reviews} size="sm" />
        </div>

        {soldOut ? null : (
          <div className={styles.priceRow}>
            <div className={styles.priceGroup}>
              <span className={styles.price}><bdi dir="ltr">{formatCurrency(price)}</bdi></span>
              {oldPrice || originalPrice ? (
                <span className={styles.oldPrice}><bdi dir="ltr">{formatCurrency(oldPrice || originalPrice)}</bdi></span>
              ) : null}
            </div>
          </div>
        )}
      </div>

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
              alt=""
              className={styles.productImage}
              loading="lazy"
              decoding="async"
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageError(true)}
            />
          </>
        ) : (
          <ImageIcon size={48} className={styles.imagePlaceholder} aria-hidden="true" />
        )}

        {badge ? (
          <div className={styles.badgeOverlay}>
            <Badge text={badge} variant={soldOut ? 'sale' : getBadgeVariant(badge)} />
          </div>
        ) : null}

        {soldOut ? null : (
          <div className={styles.quickActions}>
            <button
              type="button"
              className={styles.quickBtn}
              aria-label={heartLabel}
              disabled={wishlist.busy}
              onClick={() => void wishlist.toggle()}
            >
              <Heart size={16} strokeWidth={1.8} fill={wishlist.saved ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/** Holds a product card's place while it loads: the card's own boxes, so its own height. */
export function ProductCardSkeleton() {
  return (
    <div className={`${styles.card} ${styles.placeholder}`} data-product-placeholder="" aria-hidden="true">
      <div className={styles.body}>
        <div className={`${styles.category} ${styles.line}`}><Skeleton variant="text" width="40%" /></div>
        <div className={`${styles.name} ${styles.line}`}><Skeleton variant="text" width="75%" /></div>
        <div className={`${styles.stars} ${styles.unseen}`}><StarRating rating={0} size="sm" /></div>
        <div className={styles.priceRow}>
          <div className={`${styles.price} ${styles.line}`}><Skeleton variant="text" width="35%" /></div>
        </div>
      </div>
      <div className={styles.imageArea}>
        <div className={styles.skeletonWrap}><Skeleton variant="image" /></div>
      </div>
    </div>
  );
}

export default ProductCard;
