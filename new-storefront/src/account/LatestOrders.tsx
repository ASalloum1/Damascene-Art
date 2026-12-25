import { countWords } from '@shared/countWords.mjs';
import { useState } from 'react';
import { Link } from 'react-router';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import type { useOrders } from '../orders/orders';
import { Failed, Waiting } from '../parts/States';
import { Section } from './Section';
import { useLatestOrders, type LatestOrder } from './useLatestOrders';
import { ACCOUNT_COPY } from './words/account';

const PICTURES = 3;
const TONE: Partial<Record<LatestOrder['status']['key'], 'good' | 'bad'>> = { completed: 'good', cancelled: 'bad', refused: 'bad' };

export function LatestOrders({ orders }: { orders: ReturnType<typeof useOrders> }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const { state, retry, latest } = useLatestOrders(orders);
  return (
    <Section id="acct-orders" title={words.recentOrders} action={state === 'some' ? <Link className="link" to="/orders">{words.allOrders}</Link> : undefined}>
      {state === 'failed' ? <Failed onRetry={retry}>{words.ordersError}</Failed> : state === 'loading' ? <Waiting text={words.ordersLoading} />
        : state === 'none' ? <div className="notice"><div className="notice-words"><strong>{words.ordersEmpty}</strong><p>{words.ordersEmptyHint}</p></div><Link className="solid" to="/shop">{words.browseShop}</Link></div>
          : <ul className="acct-orders">{latest.map((order) => <OrderRow key={order.id} order={order} />)}</ul>}
    </Section>
  );
}

/** One order: its products, its number, and where it stands. All of it opens the order. */
function OrderRow({ order }: { order: LatestOrder }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  // A product that left the shop can have no photo any more.
  const [gone, setGone] = useState<string[]>([]);
  const pictures = order.pictures.filter((one) => !gone.includes(one));
  return (
    <li>
      <span className="acct-pictures">{pictures.slice(0, PICTURES).map((one) => <img key={one} src={one} alt="" width={56} height={70} loading="lazy" onError={() => setGone((now) => [...now, one])} />)}{pictures.length > PICTURES && <span dir="ltr" aria-hidden="true">+{pictures.length - PICTURES}</span>}</span>
      <div className="acct-order">
        <Link to={order.to} aria-label={`${words.viewOrder} ${order.number}`}><bdi dir="ltr">{order.number}</bdi></Link>
        <p><span>{dayOf(order.placedOn, lang)}</span> <span>{countWords('product', order.units, lang)}</span></p>
      </div>
      <p className="acct-total"><Money amount={order.amounts.total} />{order.coupon && <small>{words.coupon} <bdi dir="ltr">{order.coupon}</bdi></small>}</p>
      <span className="badge" data-tone={TONE[order.status.key]}>{order.status.text}</span>
    </li>
  );
}
