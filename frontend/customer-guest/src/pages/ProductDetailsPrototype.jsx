import { Truck } from 'lucide-react';
import { Badge } from '../components/Badge.jsx';
import styles from './ProductPage.module.css';

export default function ProductDetailsPrototype({
  english, product, name, quantity, rating, selector, cart, favorite, feedback,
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

  const subtotal = Math.round(product.price * 100) * quantity / 100;
  return (
    <div className={styles.details}>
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
