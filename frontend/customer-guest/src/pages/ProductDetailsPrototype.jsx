import { Check, Truck } from 'lucide-react';
import { Badge } from '../components/Badge.jsx';
import styles from './ProductPage.module.css';

export default function ProductDetailsPrototype({
  layout, english, product, name, quantity, rating, selector, cart, favorite, feedback,
}) {
  const available = product.inStock;
  const stock = available ? (english ? 'In stock' : 'متوفر') : (english ? 'Out of stock' : 'غير متوفر');
  const badge = <Badge text={stock} variant={available ? 'primary' : 'sale'} />;
  const title = <h1 className={styles.productTitle}><bdi>{name}</bdi></h1>;
  const price = (
    <div className={styles.priceBlock}>
      <span className={styles.price}><bdi dir="ltr">{product.price} $</bdi></span>
      {product.oldPrice != null && <s className={styles.oldPrice}><bdi dir="ltr">{product.oldPrice} $</bdi></s>}
    </div>
  );
  const shipping = available && (
    <p className={styles.delivery}>
      <Truck size={16} aria-hidden="true" />
      <span>{english ? 'Ships in ' : 'يُشحن خلال '}<bdi dir="ltr">3-5</bdi>{english ? ' business days' : ' أيام عمل'}</span>
    </p>
  );
  const heading = (
    <div className={styles.heading}>
      <div className={styles.titleRow} data-available={available}>{title}{badge}</div>
      {rating}
    </div>
  );

  if (layout === 'B') {
    return (
      <div className={styles.details} data-layout={layout}>
        {heading}
        <div className={styles.offer}>{price}{shipping}</div>
        <div className={styles.purchase}>
          <div className={styles.pair}>{selector}{cart}</div>
          {favorite}
        </div>
        {feedback}
      </div>
    );
  }

  if (layout === 'C') {
    const subtotal = Math.round(product.price * 100) * quantity / 100;
    return (
      <div className={styles.details} data-layout={layout}>
        {heading}
        <div className={styles.order}>
          <div className={styles.split}>
            <span>{english ? 'Unit price' : 'سعر القطعة'}</span>
            {price}
          </div>
          <div className={styles.split}>
            <span>{english ? 'Quantity' : 'الكمية'}</span>
            {selector}
          </div>
          <div className={styles.split} aria-live="polite" aria-atomic="true">
            <strong>{english ? 'Subtotal' : 'مجموع القطع'}</strong>
            <strong><bdi dir="ltr">{subtotal} $</bdi></strong>
          </div>
        </div>
        <div className={styles.purchase}>{cart}{favorite}</div>
        {feedback}
        {shipping}
      </div>
    );
  }

  if (layout === 'D') {
    return (
      <div className={styles.details} data-layout={layout}>
        <div className={styles.heading}>
          <div className={styles.split}>{title}{favorite}</div>
          {rating}
        </div>
        <div className={styles.offer}>
          {price}
          <div className={styles.titleRow} data-available={available}>{badge}{shipping}</div>
        </div>
        <div className={styles.checkout}>
          <div className={styles.pair}>
            <span>{english ? 'Quantity' : 'الكمية'}</span>
            {selector}
          </div>
          {cart}
        </div>
        {feedback}
      </div>
    );
  }

  return (
    <div data-layout="A">
      <div className={styles.badgeWrap}>{badge}</div>
      {title}
      <div className={styles.ratingWrap}>{rating}</div>
      <div className={styles.priceBlock}>
        <span className={styles.price}>{product.price} $</span>
        {product.oldPrice != null && <span className={styles.oldPrice}>{product.oldPrice} $</span>}
      </div>
      <div className={styles.actions}>{selector}{cart}{favorite}</div>
      {feedback}
      <p className={styles.availability}>
        <Check size={16} />
        {english ? (available ? 'In stock, ships in 3-5 business days' : 'Currently unavailable')
          : (available ? 'متوفر، يُشحن خلال 3-5 أيام عمل' : 'غير متوفر حالياً')}
      </p>
    </div>
  );
}
