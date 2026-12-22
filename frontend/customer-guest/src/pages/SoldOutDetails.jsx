import { useEffect, useRef } from 'react';
import { Gem } from 'lucide-react';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { soldOutCopy } from '../utils/soldOutCopy.js';
import styles from './ProductPage.module.css';

/**
 * A product that is «غير متوفر حالياً» (#375): no price, quantity, cart or wishlist, only a way
 * to ask for one like it as a custom order.
 */
export default function SoldOutDetails({ english, product, name, rating, onNavigate, takeFocus = false }) {
  const copy = soldOutCopy[english ? 'en' : 'ar'];
  const offerRef = useRef(null);
  // It sold out while the customer was adding it: move from the button that is gone to the news.
  useEffect(() => {
    if (takeFocus) offerRef.current?.focus();
  }, [takeFocus]);

  return (
    <div className={styles.details} data-sold-out="">
      <div className={styles.heading}>
        <div className={styles.titleRow}>
          <h1 className={styles.productTitle}><bdi>{name}</bdi></h1>
          <Badge text={english ? 'Out of stock' : 'غير متوفر'} variant="sale" />
        </div>
        {rating}
      </div>
      {product.description && <p className={styles.description} dir="auto">{product.description}</p>}
      <div className={styles.order}>
        <p ref={offerRef} tabIndex={-1} className={styles.offer}>{copy.offer}</p>
        <Button variant="primary" icon={Gem} full onClick={() => onNavigate?.('custom', { productId: product.id })}>
          {copy.request}
        </Button>
      </div>
    </div>
  );
}
