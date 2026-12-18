import { formatPrice } from '../utils/currency.js';
import { isolatedList } from '../../../shared/inlineValue.jsx';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '../components/Button.jsx';
import { paymentLabel, useAccountLanguage } from './customerAccount/format.js';
import styles from './ConfirmationPage.module.css';

// Shows the order returned by POST /api/customers/checkout, which CheckoutPage
// passes in as params.order.
export function ConfirmationPage({ onNavigate, params }) {
  const { lang, english } = useAccountLanguage();
  const order = params?.order ?? null;

  if (!order) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>لا يوجد طلب لعرضه</h1>
        <p className={styles.orderNum}>تجد كل طلباتك في صفحة طلباتي.</p>
        <div className={styles.ctaRow}>
          <Button variant="primary" onClick={() => onNavigate?.('my-orders')}>
            طلباتي
          </Button>
          <Button variant="outline" onClick={() => onNavigate?.('shop')}>
            متابعة التسوق
          </Button>
        </div>
      </div>
    );
  }

  const items = order.product_carts ?? [];
  const shipping = order.shipping;
  const address = shipping
    ? [shipping.street, shipping.city, shipping.country].filter(Boolean)
    : [];

  return (
    <div className={styles.page}>
      <CheckCircle2 size={64} className={styles.icon} />

      <h1 className={styles.title}>شكراً لك! تم تأكيد طلبك</h1>

      <p className={styles.orderNum}>
        رقم الطلب: <span><bdi dir="ltr">{order.order_number}</bdi></span>
      </p>

      <section className={styles.detailsCard} aria-labelledby="confirmation-details-heading">
        <h2 id="confirmation-details-heading" className={styles.detailsHeading}>تفاصيل الطلب</h2>

        <ul className={styles.itemList} aria-label="منتجات الطلب">
          {items.map((item) => (
            <li key={item.id} className={styles.detailRow}>
              <span className={styles.detailLabel}>
                <bdi>{item.product?.name ?? `#${item.product_id}`}</bdi> × {item.count}
              </span>
              <span className={styles.detailValue}><bdi dir="ltr">{formatPrice(item.sum_price)}</bdi></span>
            </li>
          ))}
        </ul>

        <dl className={styles.detailList}>
          <div className={styles.detailRow}>
            <dt className={styles.detailLabel}>الشحن</dt>
            <dd className={styles.detailValue}><bdi dir="ltr">{formatPrice(order.shipping_cost)}</bdi></dd>
          </div>
          {Number(order.discount) > 0 ? (
            <div className={styles.detailRow}>
              <dt className={styles.detailLabel}>الخصم</dt>
              <dd className={styles.detailValue}><bdi dir="ltr">{formatPrice(-order.discount)}</bdi></dd>
            </div>
          ) : null}
          <div className={styles.detailRow}>
            <dt className={styles.detailLabel}>الإجمالي</dt>
            <dd className={styles.detailValue}><bdi dir="ltr">{formatPrice(order.total_price)}</bdi></dd>
          </div>
          <div className={styles.detailRow}>
            <dt className={styles.detailLabel}>{english ? 'Payment method' : 'طريقة الدفع'}</dt>
            <dd className={styles.detailValue}><bdi>{paymentLabel(order, lang)}</bdi></dd>
          </div>
          {address.length ? (
            <div className={styles.detailRow}>
              <dt className={styles.detailLabel}>عنوان التوصيل</dt>
              <dd className={styles.detailValue}>{isolatedList(address, '، ')}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <div className={styles.ctaRow}>
        {/* The order page holds the tracking stages; the separate tracking page is gone (#253). */}
        <Button variant="primary" onClick={() => onNavigate?.('my-orders', { orderId: order.id })}>
          عرض الطلب
        </Button>
        <Button variant="outline" onClick={() => onNavigate?.('my-orders')}>
          طلباتي
        </Button>
        <Button variant="outline" onClick={() => onNavigate?.('shop')}>
          متابعة التسوق
        </Button>
      </div>
    </div>
  );
}

export default ConfirmationPage;
