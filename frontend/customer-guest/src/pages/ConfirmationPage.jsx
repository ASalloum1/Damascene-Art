import { formatPrice } from '../utils/currency.js';
import { SHIPPING_COPY } from '../utils/shippingCopy.js';
import { isolatedList } from '../../../shared/inlineValue.jsx';
import { countryName } from '../../../shared/countries.mjs';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '../components/Button.jsx';
import { StoreSurface } from '../components/StoreSurface.jsx';
import { paymentLabel, useAccountLanguage } from './customerAccount/format.js';
import styles from './ConfirmationPage.module.css';

// Shows the order returned by POST /api/customers/checkout, which CheckoutPage
// passes in as params.order.
export function ConfirmationPage({ onNavigate, params }) {
  const { lang, english } = useAccountLanguage();
  const order = params?.order ?? null;

  if (!order) {
    return (
      <StoreSurface>
        <div className={styles.page}>
          <h1 className={styles.title}>{english ? 'No order to display' : 'لا يوجد طلب لعرضه'}</h1>
          <p className={styles.orderNum}>{english ? 'You can find your orders in My orders.' : 'تجد كل طلباتك في صفحة طلباتي.'}</p>
          <div className={styles.ctaRow}>
            <Button variant="primary" onClick={() => onNavigate?.('my-orders')}>
              {english ? 'My orders' : 'طلباتي'}
            </Button>
            <Button variant="outline" onClick={() => onNavigate?.('shop')}>
              {english ? 'Continue shopping' : 'متابعة التسوق'}
            </Button>
          </div>
        </div>
      </StoreSurface>
    );
  }

  const items = order.product_carts ?? [];
  const shipping = order.shipping;
  // No courier collects money abroad: the store agrees shipping and payment with the customer,
  // which is also what the order's invoice says.
  const abroad = order.is_domestic === false;
  const address = shipping
    ? [shipping.street, shipping.city, countryName(shipping.country, lang)].filter(Boolean)
    : [];

  return (
    <StoreSurface>
      <div className={styles.page}>
        <CheckCircle2 size={64} className={styles.icon} />

        <h1 className={styles.title}>{english ? 'Thank you! Your order is confirmed' : 'شكراً لك! تم تأكيد طلبك'}</h1>

        <p className={styles.orderNum}>
          {english ? 'Order number' : 'رقم الطلب'}: <span><bdi dir="ltr">{order.order_number}</bdi></span>
        </p>
        {/* The email leaves after the order is saved, so the page never says that it arrived (#381). */}
        <p className={styles.orderNum}>
          {english ? 'Your order invoice is on its way to' : 'فاتورة طلبك في طريقها إلى بريدك الإلكتروني'} <bdi dir="ltr">{order.customer?.email}</bdi>
        </p>

        <section className={styles.detailsCard} aria-labelledby="confirmation-details-heading">
          <h2 id="confirmation-details-heading" className={styles.detailsHeading}>{english ? 'Order details' : 'تفاصيل الطلب'}</h2>

          <ul className={styles.itemList} aria-label={english ? 'Order products' : 'منتجات الطلب'}>
            {items.map((item) => (
              <li key={item.id} className={styles.detailRow}>
                <span className={styles.detailLabel}>
                  <bdi>{(english && item.product?.english_name) || item.product?.name || `#${item.product_id}`}</bdi> × {item.count}
                </span>
                <span className={styles.detailValue}><bdi dir="ltr">{formatPrice(item.sum_price)}</bdi></span>
              </li>
            ))}
          </ul>

          <dl className={styles.detailList}>
            {abroad ? null : (
              <div className={styles.detailRow}>
                <dt className={styles.detailLabel}>{SHIPPING_COPY[lang].label}</dt>
                <dd className={styles.detailValue}>{SHIPPING_COPY[lang].payment}</dd>
              </div>
            )}
            {Number(order.discount) > 0 ? (
              <div className={styles.detailRow}>
                <dt className={styles.detailLabel}>{english ? 'Discount' : 'الخصم'}</dt>
                <dd className={styles.detailValue}><bdi dir="ltr">{formatPrice(-order.discount)}</bdi></dd>
              </div>
            ) : null}
            <div className={styles.detailRow}>
              <dt className={styles.detailLabel}>{english ? 'Total' : 'الإجمالي'}</dt>
              <dd className={styles.detailValue}><bdi dir="ltr">{formatPrice(order.total_price)}</bdi></dd>
              {abroad ? <dd className={styles.detailNote}>{SHIPPING_COPY[lang].abroad}</dd> : null}
            </div>
            {abroad ? null : (
              <div className={styles.detailRow}>
                <dt className={styles.detailLabel}>{english ? 'Payment method' : 'طريقة الدفع'}</dt>
                <dd className={styles.detailValue}><bdi>{paymentLabel(order, lang)}</bdi></dd>
              </div>
            )}
            {address.length ? (
              <div className={styles.detailRow}>
                <dt className={styles.detailLabel}>{english ? 'Delivery address' : 'عنوان التوصيل'}</dt>
                <dd className={styles.detailValue}>{isolatedList(address, english ? ', ' : '، ')}</dd>
              </div>
            ) : null}
          </dl>
        </section>

        <div className={styles.ctaRow}>
          {/* The order page holds the tracking stages; the separate tracking page is gone (#253). */}
          <Button variant="primary" onClick={() => onNavigate?.('my-orders', { orderId: order.id })}>
            {english ? 'View order' : 'عرض الطلب'}
          </Button>
          <Button variant="outline" onClick={() => onNavigate?.('my-orders')}>
            {english ? 'My orders' : 'طلباتي'}
          </Button>
          <Button variant="outline" onClick={() => onNavigate?.('shop')}>
            {english ? 'Continue shopping' : 'متابعة التسوق'}
          </Button>
        </div>
      </div>
    </StoreSurface>
  );
}

export default ConfirmationPage;
