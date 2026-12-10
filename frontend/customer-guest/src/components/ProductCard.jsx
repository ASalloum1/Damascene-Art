import { Heart, Eye, ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { customerFetch } from '../api/customerAuth.js';
import { useApi } from '../context/apiContext.js';
import { useToast } from './toastContext.js';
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

/** The heart's action: saves the product to a signed-in customer's wishlist. */
function useAddToWishlist(productId) {
  const { baseUrl, session } = useApi();
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const add = async () => {
    if (saving) return;
    if (!session.user) {
      showToast({ message: 'سجّل الدخول لتحفظ المنتجات في المفضلة.', type: 'info' });
      return;
    }
    setSaving(true);
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/wish-lists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product_id: productId }),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      setSaved(true);
      showToast({ message: 'أُضيف المنتج إلى المفضلة.', type: 'success' });
    } catch (err) {
      console.error('useAddToWishlist: wishlist add failed', { productId, message: err?.message });
      showToast({ message: 'تعذّرت إضافة المنتج إلى المفضلة، حاول مرة أخرى.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return { add, saving, saved };
}

// TODO(routing): convert article[role="button"] to <a href> once a URL contract
// for product detail pages exists. Tracks audit 2.4 row 4.
export function ProductCard({ product, onNavigate, onQuickView }) {
  const { id, name, cat, category, price, oldPrice, originalPrice, rating, reviews, badge, image } = product;
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const addToWishlist = useAddToWishlist(id);

  const handleNavigate = () => onNavigate?.(id);

  const handleKeyDown = (e) => {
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
            aria-label="إضافة للمفضلة"
            disabled={addToWishlist.saving}
            onClick={(e) => {
              stop(e);
              void addToWishlist.add();
            }}
          >
            <Heart size={16} strokeWidth={1.8} fill={addToWishlist.saved ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={styles.quickBtn}
            aria-label="معاينة سريعة"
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
        <p className={styles.category}>{cat || category}</p>
        <h3 className={styles.name}>{name}</h3>

        <div className={styles.stars}>
          <StarRating rating={rating} reviewCount={reviews} size="sm" />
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
