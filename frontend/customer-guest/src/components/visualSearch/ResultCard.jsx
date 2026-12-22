import { formatCurrency } from '../../utils/currency.js';
import React, { useCallback } from 'react';
import { Star, ImageIcon } from 'lucide-react';
import { categoryLabel } from '../../api/catalogApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { DEFAULT_VISUAL_SEARCH_COPY } from './visualSearchCopy.js';
import styles from './ResultCard.module.css';

function ResultCardImpl({ result, onProductClick, copy = DEFAULT_VISUAL_SEARCH_COPY, english = false }) {
  const { product, matched_image_url, similarity_score, rank } = result;

  const showBadge = Number.isFinite(similarity_score) && similarity_score >= 0.5;
  const percent = showBadge ? Math.round(similarity_score * 100) : null;
  // Out-of-stock products stay in the results, marked like the storefront.
  const soldOut = product?.in_stock === false;

  const matchedSrc = resolveImageUrl(matched_image_url);
  const thumbSrc = resolveImageUrl(product?.thumbnail_url);
  const imgSrc = matchedSrc ?? thumbSrc;

  const handleClick = useCallback(() => {
    onProductClick(product, rank, similarity_score);
  }, [onProductClick, product, rank, similarity_score]);

  return (
    <button
      type="button"
      className={styles.card}
      onClick={handleClick}
      aria-label={copy.viewProduct(product?.name ?? '')}
    >
      <div className={styles.imageArea}>
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={product?.name ?? ''}
            className={styles.productImage}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className={styles.imagePlaceholder} aria-hidden="true">
            <ImageIcon size={48} />
          </div>
        )}
        {showBadge ? (
          <span
            className={styles.similarityBadge}
            aria-label={copy.matchLabel(percent)}
          >
            <Star size={12} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            <span aria-hidden="true">{copy.matchBadge(percent)}</span>
          </span>
        ) : null}
        {soldOut ? <span className={styles.stockBadge}>{copy.outOfStock}</span> : null}
      </div>

      <div className={styles.body}>
        {product?.category?.name ? (
          <p className={styles.category}><bdi>{categoryLabel(product.category, english)}</bdi></p>
        ) : null}
        <h3 className={styles.name}><bdi>{product?.name}</bdi></h3>
        <p className={styles.price}><bdi dir="ltr">{formatCurrency(product?.price)}</bdi></p>
      </div>
    </button>
  );
}

export const ResultCard = React.memo(ResultCardImpl);
export default ResultCard;
