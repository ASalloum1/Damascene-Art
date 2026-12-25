import { countryName } from '@shared/countries.mjs';
import { Check } from 'lucide-react';
import { Fragment } from 'react';
import { Link, useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { useTitle } from '../lib/title';
import { PageHead } from '../parts/States';
import { paymentOf, productName, productPicture, type Order } from './orders';
import { SHIPPING } from './words';
import '../styles/orders.css';

/** The order that the checkout has just placed. It stays with this entry of the history, so a reload shows it again. */
export function Confirmation() {
  const { t, lang } = useLang();
  useTitle(t('تأكيد الطلب', 'Order Confirmation'));
  const order = (useLocation().state as { order?: Order } | null)?.order;
  if (!order) {
    return (
      <div className="page">
        <PageHead title={t('لا يوجد طلب لعرضه', 'No order to display')}><p>{t('تجد كل طلباتك في صفحة طلباتي.', 'You can find your orders in My orders.')}</p></PageHead>
        <div className="placed-do"><Link className="solid" to="/orders">{t('طلباتي', 'My orders')}</Link><Link className="outline" to="/shop">{t('متابعة التسوق', 'Continue shopping')}</Link></div>
      </div>
    );
  }
  // No courier collects money abroad: the store agrees on shipping and payment with the customer, as the invoice says.
  const abroad = order.is_domestic === false, words = SHIPPING[lang];
  const address = [order.shipping?.street, order.shipping?.city, countryName(order.shipping?.country, lang)].filter(Boolean);
  return (
    <div className="page placed">
      <header className="placed-head">
        <span className="placed-mark" aria-hidden="true"><Check /></span>
        <h1>{t('شكراً لك! تم تأكيد طلبك', 'Thank you! Your order is confirmed')}</h1>
        <p>{t('رقم الطلب', 'Order number')}: <strong><bdi dir="ltr">{order.order_number}</bdi></strong></p>
        {/* The email leaves after the order is saved, so the page never says that it arrived (#381). */}
        <p>{t('فاتورة طلبك في طريقها إلى بريدك الإلكتروني', 'Your order invoice is on its way to')} <bdi dir="ltr">{order.customer?.email}</bdi></p>
        <div className="placed-do"><Link className="solid" to={`/orders/${order.id}`}>{t('عرض الطلب', 'View order')}</Link><Link className="outline" to="/shop">{t('متابعة التسوق', 'Continue shopping')}</Link></div>
      </header>
      <section className="bill placed-bill" aria-labelledby="placed-bill">
        <h2 id="placed-bill">{t('تفاصيل الطلب', 'Order details')}</h2>
        <ul aria-label={t('منتجات الطلب', 'Order products')}>
          {order.product_carts.map((line) => {
            const picture = productPicture(line);
            return (
              <li key={line.id} className="bill-line">
                <span className="bill-picture">{picture && <img src={picture} alt="" onError={hideBroken} width={64} height={80} />}</span>
                <p className="bill-name"><bdi>{productName(line, lang) || `#${line.product_id}`}</bdi> × <bdi>{line.count}</bdi></p>
                <strong><Money amount={line.sum_price} /></strong>
              </li>
            );
          })}
        </ul>
        <dl>
          {!abroad && <div><dt>{words.label}</dt><dd>{words.payment}</dd></div>}
          {order.discount > 0 && <div><dt>{t('الخصم', 'Discount')}</dt><dd><Money amount={-order.discount} /></dd></div>}
          {!abroad && <div><dt>{t('طريقة الدفع', 'Payment method')}</dt><dd><bdi>{paymentOf(order, lang)}</bdi></dd></div>}
          {address.length > 0 && <div><dt>{t('عنوان التوصيل', 'Delivery address')}</dt><dd>{address.map((part, at) => <Fragment key={at}>{at > 0 && t('، ', ', ')}<bdi>{part}</bdi></Fragment>)}</dd></div>}
          <div className="bill-total"><dt>{t('الإجمالي', 'Total')}</dt><dd><Money amount={order.total_price} /></dd></div>
        </dl>
        {abroad && <p>{words.abroad}</p>}
      </section>
    </div>
  );
}
