import { countWords } from '@shared/countWords.mjs';
import { useState } from 'react';
import { Link } from 'react-router';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { orderDay, productPicture, statusOf, useOrders, type Order } from '../orders/orders';
import { Failed, Waiting } from '../parts/States';
import { Section } from './Section';
import { ACCOUNT_COPY } from './words/account';

const SHOWN = 3, PICTURES = 3;
const TONE: Partial<Record<Order['status'], 'good' | 'bad'>> = { completed: 'good', cancelled: 'bad', refused: 'bad' };
type Row = Order & { coupon_name?: string | null };

export function LatestOrders({ orders: { data, failed, retry } }: { orders: ReturnType<typeof useOrders> }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  return (
    <Section id="acct-orders" title={words.recentOrders} action={data && data.length > 0 ? <Link className="link" to="/orders">{words.allOrders}</Link> : undefined}>
      {!data ? (failed ? <Failed onRetry={retry}>{words.ordersError}</Failed> : <Waiting text={words.ordersLoading} />)
        : !data.length ? <div className="notice"><div className="notice-words"><strong>{words.ordersEmpty}</strong><p>{words.ordersEmptyHint}</p></div><Link className="solid" to="/shop">{words.browseShop}</Link></div>
          : <ul className="acct-orders">{data.slice(0, SHOWN).map((order) => <OrderRow key={order.id} order={order} />)}</ul>}
    </Section>
  );
}

/** One order: its products, its number, and where it stands. All of it opens the order. */
function OrderRow({ order }: { order: Row }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  // A product that left the shop can have no photo any more.
  const [gone, setGone] = useState<string[]>([]);
  const pictures = [...new Set(order.product_carts.map(productPicture))].filter((one) => one !== null).filter((one) => !gone.includes(one));
  return (
    <li>
      <span className="acct-pictures">{pictures.slice(0, PICTURES).map((one) => <img key={one} src={one} alt="" width={56} height={70} loading="lazy" onError={() => setGone((now) => [...now, one])} />)}{pictures.length > PICTURES && <span dir="ltr" aria-hidden="true">+{pictures.length - PICTURES}</span>}</span>
      <div className="acct-order">
        <Link to={`/orders/${order.id}`} aria-label={`${words.viewOrder} ${order.order_number}`}><bdi dir="ltr">{order.order_number}</bdi></Link>
        <p><span>{dayOf(orderDay(order), lang)}</span> <span>{countWords('product', order.items_count, lang)}</span></p>
      </div>
      <p className="acct-total"><Money amount={order.total_price} />{order.coupon_name && <small>{words.coupon} <bdi dir="ltr">{order.coupon_name}</bdi></small>}</p>
      <span className="badge" data-tone={TONE[order.status]}>{statusOf(order)[lang]}</span>
    </li>
  );
}
