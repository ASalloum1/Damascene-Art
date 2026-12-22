import { useEffect, useRef } from 'react';
import { Gem } from 'lucide-react';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import styles from './ProductPage.module.css';

/**
 * A product that is «غير متوفر حالياً» (#375): no price, quantity, cart or wishlist, only a way
 * to ask for one like it as a custom order.
 */
export default function SoldOutDetails({ english, product, name, rating, onNavigate, variant, takeFocus = false }) {
  const offerRef = useRef(null);
  // It sold out while the customer was adding it: move from the button that is gone to the news.
  useEffect(() => {
    if (takeFocus) offerRef.current?.focus();
  }, [takeFocus]);
  const heading = (
    <div className={styles.heading}>
      <div className={styles.titleRow}>
        <h1 className={styles.productTitle}><bdi>{name}</bdi></h1>
        <Badge text={english ? 'Out of stock' : 'غير متوفر'} variant="sale" />
      </div>
      {rating}
    </div>
  );
  const description = product.description && (
    <p className={styles.description} dir="auto">{product.description}</p>
  );
  const offer = (
    <p ref={offerRef} tabIndex={-1} className={styles.offer}>
      {english
        ? 'This product is currently unavailable, but we can make one like it for you. Making it takes longer, up to a month.'
        : 'هذا المنتج غير متوفر حالياً، ويمكننا صنع منتج مثله لك. يستغرق الصنع وقتاً أطول، وقد يصل إلى شهر.'}
    </p>
  );
  const request = (
    <Button variant="primary" icon={Gem} full={variant !== 'B'}
      onClick={() => onNavigate?.('custom', { productId: product.id })}>
      {english ? 'Request one like it' : 'اطلب منتجاً مثله'}
    </Button>
  );

  if (variant === 'B') {
    return (
      <div className={styles.details} data-sold-out="B">
        {heading}
        {description}
        <div className={styles.offerPlain}>{offer}<div className={styles.purchase}>{request}</div></div>
      </div>
    );
  }
  if (variant === 'C') {
    return (
      <div className={styles.details} data-sold-out="C">
        {heading}
        {description}
        <div className={styles.order}>
          <div className={styles.split}>
            <span>{english ? 'Availability' : 'التوفر'}</span>
            <strong>{english ? 'Currently unavailable' : 'غير متوفر حالياً'}</strong>
          </div>
          <div className={styles.split}>
            <span>{english ? 'Making one like it' : 'صنع منتج مثله'}</span>
            <strong>{english ? 'Up to a month' : 'قد يصل إلى شهر'}</strong>
          </div>
          <div className={styles.offerRow}>{offer}</div>
        </div>
        {request}
      </div>
    );
  }
  return (
    <div className={styles.details} data-sold-out="A">
      {heading}
      {description}
      <div className={styles.order}>{offer}{request}</div>
    </div>
  );
}
