import { ArrowLeft, ArrowRight, Ban } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useStoreRatingLink } from '../account/storeRating';
import { errorText } from '../lib/answer';
import { counted, PIECES } from '../lib/count';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { useToast } from '../lib/toast';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import { addressLine, agreedWithStore, courierPrice, orderDay, paymentOf, productName, productPicture, sendInvoice, stageDays, statusOf, useOrder, type Order } from './orders';
import { Return } from './Return';
import { Stages } from './Stages';
import { INVOICE_ERRORS, SHIPPING } from './words';

export function OrderPage({ id }: { id: number }) {
  const { t, lang } = useLang();
  const { data: order, failed, missing, error, retry } = useOrder(id);
  // The email after a delivery opens the order with the question about the store.
  const [query] = useSearchParams(), go = useNavigate();
  const leaveLink = useCallback(() => void go(`/orders/${id}`, { replace: true, preventScrollReset: true }), [go, id]);
  useStoreRatingLink({ asked: query.get('rate') === 'store', order: order ?? null, onClosed: leaveLink });
  const Back = lang === 'ar' ? ArrowRight : ArrowLeft;
  const back = t('العودة إلى الطلبات', 'Back to orders');
  return (
    <div className="page order">
      <Link className="link order-back" to="/orders"><Back aria-hidden /> {back}</Link>
      {missing ? <Empty action={<Link className="solid" to="/orders">{back}</Link>}><h1>{t('لم نجد هذا الطلب', 'We could not find this order')}</h1><p>{t('ربما حُذف أو لا يخص حسابك.', 'It may have been removed or belong to another account.')}</p></Empty>
        : order ? <Details order={order} />
          : failed ? <Failed onRetry={retry}><strong>{t('تعذّر تحميل تفاصيل الطلب', 'Could not load this order')}.</strong> {errorText(error, lang)}</Failed>
            : <Waiting text={t('جارٍ تحميل الطلب…', 'Loading the order…')} />}
    </div>
  );
}

function Details({ order }: { order: Order }) {
  const { t, lang } = useLang();
  const status = statusOf(order), stopped = status.step < 0, words = SHIPPING[lang], abroad = agreedWithStore(order);
  // An order leaves only after its terms are agreed, and how it is paid is not recorded.
  const waits = abroad && (order.status === 'new' || order.status === 'processing');
  const payment = waits ? words.abroad : abroad ? null : paymentOf(order, lang);
  return (
    <>
      <PageHead title={<>{t('الطلب', 'Order')} <bdi dir="ltr">{order.order_number}</bdi></>} side={order.status !== 'cancelled' && <Invoice id={order.id} />}>
        <p>{dayOf(orderDay(order), lang)} · {counted(order.items_count, lang, PIECES, ['product', 'products'])} · <Money amount={order.total_price} /></p>
      </PageHead>
      {stopped
        ? <div className="panel order-stopped" role="status"><Ban aria-hidden /><div><p><strong>{t(`هذا الطلب ${status.ar}`, `This order is ${status.en.toLowerCase()}`)}</strong></p><p>{t('لن تتقدم حالته بعد الآن.', 'Its status will not change any further.')}</p></div></div>
        : <div className="panel"><Stages wide step={status.step} days={stageDays(order)} label={`${t('مراحل الطلب', 'Order stages')}: ${status[lang]}`} /></div>}
      <div className="cart-in order-in">
        <div className="order-parts">
          <section aria-labelledby="order-products">
            <h2 id="order-products">{t('المنتجات', 'Products')}</h2>
            <ul>{order.product_carts.map((line) => {
              const picture = productPicture(line), back = line.returned_ordinals?.length ?? 0;
              return (
                <li key={line.id} className="line order-line">
                  <span className="line-picture">{picture && <img src={picture} alt="" onError={hideBroken} width={112} height={140} loading="lazy" />}</span>
                  <div className="line-words">
                    <p className="order-name"><bdi>{productName(line, lang)}</bdi></p>
                    <p className="fine">{t('الكمية', 'Quantity')}: <bdi>{line.count}</bdi>{line.count > 1 && <> · <Money amount={line.sum_price / line.count} /> {t('للمنتج', 'each')}</>}</p>
                    {back > 0 && <p><span className="badge">{t('مرتجع', 'Returned')}: <bdi>{back}</bdi></span></p>}
                  </div>
                  <strong className="order-sum"><Money amount={line.sum_price} /></strong>
                </li>
              );
            })}</ul>
          </section>
          <section aria-labelledby="order-delivery">
            <h2 id="order-delivery">{t('التوصيل والدفع', 'Delivery and payment')}</h2>
            <dl className="order-facts">
              {payment && <div><dt>{t('الدفع', 'Payment')}</dt><dd><bdi>{payment}</bdi></dd></div>}
              {order.shipping && <div><dt>{t('العنوان', 'Address')}</dt><dd><bdi>{addressLine(order.shipping, lang)}</bdi></dd></div>}
            </dl>
          </section>
          {(order.status === 'completed' || (order.status === 'returned' && order.return_request)) && <Return order={order} />}
        </div>
        <Receipt order={order} abroad={abroad} />
      </div>
    </>
  );
}

function Receipt({ order, abroad }: { order: Order; abroad: boolean }) {
  const { t } = useLang();
  const courier = courierPrice(order);
  const row = (name: string, amount: number, total = false) => <div className={total ? 'bill-total' : undefined}><dt>{name}</dt><dd><Money amount={amount} /></dd></div>;
  return (
    <aside className="bill" aria-labelledby="order-bill">
      <h2 id="order-bill">{t('الملخص', 'Summary')}</h2>
      <dl>
        {row(t('المجموع', 'Subtotal'), order.subtotal)}
        {order.discount > 0 && row(t('الخصم', 'Discount'), -order.discount)}
        {order.shipping_cost > 0 && row(t('الشحن', 'Shipping'), order.shipping_cost)}
        {order.wrapping_cost > 0 && row(t('التغليف', 'Gift wrapping'), order.wrapping_cost)}
        {courier === null ? row(t('الإجمالي', 'Total'), order.total_price, true) : (
          // The order's own total stays the products after the discount.
          <>
            {row(t('إجمالي الطلب', 'Order total'), order.total_price, true)}
            {row(abroad ? t('الشحن', 'Shipping') : t('الشحن (للمندوب)', 'Shipping (to the courier)'), courier)}
            {row(t('المبلغ الكلي', 'Grand total'), Math.round((order.total_price + courier) * 100) / 100, true)}
          </>
        )}
      </dl>
    </aside>
  );
}

/** The button only asks. A toast says where the invoice is going, or why it is not (#382). */
function Invoice({ id }: { id: number }) {
  const { t, lang } = useLang();
  const say = useToast();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const email = await sendInvoice(id);
      say({ kind: 'done', lasts: 8000, text: t(`فاتورة طلبك في طريقها إلى بريدك الإلكتروني \u2066${email}\u2069`, `Your order invoice is on its way to ${email}`) });
    } catch (error) {
      console.error('Invoice.send: the invoice was not sent', { id });
      say({ kind: 'error', lasts: 8000, text: errorText(error, lang, INVOICE_ERRORS) });
    }
    setBusy(false);
  };
  return <button className="outline" onClick={send} disabled={busy}>{busy ? t('جارٍ إرسال الفاتورة…', 'Sending the invoice…') : t('إعادة إرسال الفاتورة', 'Send invoice again')}</button>;
}
