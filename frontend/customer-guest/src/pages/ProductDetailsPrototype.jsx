import { Check, Truck } from 'lucide-react';
import { Badge } from '../components/Badge.jsx';
import styles from './ProductPage.module.css';

export default function ProductDetailsPrototype({
  layout, english, product, name, rating, selector, cart, favorite, feedback,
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
      {english ? 'Ships in 3-5 business days' : 'يُشحن خلال 3-5 أيام عمل'}
    </p>
  );
  const heading = (
    <div className={styles.heading}>
      <div className={styles.titleRow}>{title}{badge}</div>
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
