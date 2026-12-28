import { countWords } from '@shared/countWords.mjs';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { shortDay } from '../lib/date';
import { useLang, type Lang } from '../lib/lang';
import { photoProps } from '../lib/picture';
import { WORDS } from '../my-orders/words';
import { pastDay, productName, productPicture, useOrders, type Order } from '../orders/orders';
import { ORDER_WORDS } from '../orders/words';
import '../styles/assistant-products.css';
import '../styles/assistant-orders.css';

/**
 * The orders that an answer is about, a row each. The customer's own list says what is in them and where they are now, so a
 * conversation opened again days later shows no old stage. The browser keeps the ids of the orders, and the words of the answer.
 */
export function Orders({ ids, className = '' }: { ids: number[]; className?: string }) {
  const { t, lang } = useLang(), { data, failed, busy, retry } = useOrders();
  if (failed && !data) return <p className={`as-gone ${className}`} role="alert">{ORDER_WORDS[lang].failedAll}. <button type="button" className="link" onClick={retry}>{t('حاول مجدداً', 'Try again')}</button></p>;
  // An order that is not in the list yet can still come with the answer on its way.
  const rows = ids.map((id) => ({ id, order: data?.find((one) => one.id === id) })).filter(({ order }) => order || busy);
  return rows.length ? <ul className={className}>{rows.map(({ id, order }) => <li key={id}>{order ? <Row order={order} /> : <span className="as-product as-order" aria-hidden="true"><i /></span>}</li>)}</ul> : null;
}

/** Where the order is, in the words of its own page. One that has come says on which day. */
function placeOf(order: Order, lang: Lang) {
  const { delivered, day } = pastDay(order), { stage, over } = WORDS[lang];
  if (delivered) return lang === 'ar' ? `وصلك يوم ${shortDay(day, lang)}` : `It arrived on ${shortDay(day, lang)}`;
  return { ...stage, ...over }[order.status]?.name;
}

function Row({ order }: { order: Order }) {
  const { t, lang, dir } = useLang(), [first] = order.product_carts, picture = first && productPicture(first), Open = dir === 'rtl' ? ChevronLeft : ChevronRight;
  return (
    <Link className="as-product as-order" to={`/orders/${order.id}`}>
      {/* An order keeps the address its photo had then. When the file is gone, the row stands without it. */}
      {picture && <i><img {...photoProps(picture, '76px', ({ currentTarget }) => { currentTarget.parentElement!.hidden = true; })} alt="" width={76} height={84} /></i>}
      <span>{first && <bdi>{productName(first, lang)}</bdi>}<b>{placeOf(order, lang)}</b><small><bdi dir="ltr">{order.order_number}</bdi>{order.product_carts.length > 1 && <>{t('، ', ', ')}{countWords('product', order.items_count, lang)}</>}</small></span>
      <Open aria-hidden />
    </Link>
  );
}
