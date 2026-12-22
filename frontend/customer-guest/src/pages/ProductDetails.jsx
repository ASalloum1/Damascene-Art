import { formatCurrency } from '../utils/currency.js';
import { Badge } from '../components/Badge.jsx';
import { OrderLimitHint } from '../components/OrderLimitHint.jsx';
import styles from './ProductPage.module.css';

export default function ProductDetails({
  english, product, name, quantity, rating, selector, quantityError, limitRefused, onNavigate, cart, favorite, feedback,
}) {
  const badge = <Badge text={english ? 'In stock' : 'متوفر'} variant="primary" />;
  const title = <h1 className={styles.productTitle}><bdi>{name}</bdi></h1>;
  const price = (
    <div className={styles.priceBlock}>
      <span className={styles.price}><bdi dir="ltr">{formatCurrency(product.price)}</bdi></span>
      {product.oldPrice != null && <s className={styles.oldPrice}><bdi dir="ltr">{formatCurrency(product.oldPrice)}</bdi></s>}
    </div>
  );
  const heading = (
    <div className={styles.heading}>
      <div className={styles.titleRow} data-available="true">{title}{badge}</div>
      {rating}
    </div>
  );

  const subtotal = Math.round(product.price * 100) * quantity / 100;
  return (
    <div className={styles.details}>
      {heading}
      <div className={styles.order}>
        <div className={styles.split} role="group" aria-label={english ? 'Unit price' : 'سعر المنتج'}>
          <span>{english ? 'Unit price' : 'سعر المنتج'}</span>
          {price}
        </div>
        {product.maxQuantity !== 1 && (
          <div className={styles.split} role="group" aria-label={english ? 'Quantity' : 'الكمية'}
            aria-invalid={Boolean(quantityError)} aria-describedby={quantityError ? 'quantity-error' : undefined}>
            <span>{english ? 'Quantity' : 'الكمية'}</span>
            {selector}
          </div>
        )}
        {(limitRefused || (!quantityError && quantity === product.maxQuantity)) && (
          <OrderLimitHint productId={product.id} onNavigate={onNavigate} limit={product.maxQuantity} english={english} />
        )}
        {quantityError && <p id="quantity-error" role="alert" className={styles.statusError}>{quantityError}</p>}
        <div className={styles.split} aria-live="polite" aria-atomic="true">
          <strong>{english ? 'Subtotal' : 'مجموع المنتجات'}</strong>
          <strong><bdi dir="ltr">{formatCurrency(subtotal)}</bdi></strong>
        </div>
      </div>
      <div className={styles.purchase}>{cart}{favorite}</div>
      {feedback}
    </div>
  );
}
