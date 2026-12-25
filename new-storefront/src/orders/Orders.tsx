import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { StoreRatingRow } from '../account/StoreRating';
import { counted, ORDERS, PIECES } from '../lib/count';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import { SentRequests } from '../requests/SentRequests';
import { orderFacts, type OrderFacts } from './orderFacts';
import { OrderPage } from './OrderPage';
import type { Order } from './orders';
import { Stages } from './Stages';
import { useMyOrders } from './useMyOrders';
import { ORDER_WORDS } from './words';
import '../styles/orders.css';

/** /orders, and /orders/7 for one of them. */
export function Orders() {
  const { id } = useParams();
  return id === undefined ? <OrderList /> : <OrderPage key={id} id={Number(id)} />;
}

function OrderList() {
  const { lang } = useLang();
  const words = ORDER_WORDS[lang];
  const { orders: { state, all, problem, retry }, current, past, nothing } = useMyOrders();
  return (
    <div className="page orders">
      <PageHead title={words.title}><p>{all.length ? `${counted(all.length, lang, ORDERS, ['order', 'orders'])} · ${words.intro}` : words.intro}</p></PageHead>
      {state !== 'ready' ? state === 'failed' ? <Failed onRetry={retry}><strong>{words.failedAll}.</strong> {problem}</Failed> : <Waiting text={words.loadingAll} />
        : !nothing ? (
          <Group id="current" title={words.current} count={current.length}>
            {current.length ? <ul className="orders-now">{current.map((order) => <CurrentOrder key={order.id} order={order} />)}</ul> : <p>{words.noCurrent}</p>}
          </Group>
        ) : (
          <Empty action={<Link className="solid" to="/shop">{words.shop}</Link>}><p><strong>{words.none}</strong></p><p>{words.noneHint}</p></Empty>
        )}
      {state === 'ready' && <SentRequests />}
      {past.length > 0 && <Group id="past" title={words.past} count={past.length}><ul className="orders-past">{past.map((order) => <PastOrder key={order.id} order={order} />)}</ul></Group>}
    </div>
  );
}

const Group = ({ id, title, count, children }: { id: string; title: string; count: number; children: ReactNode }) => (
  <section className="orders-group" aria-labelledby={id}><h2 id={id}>{title} <bdi className="orders-count">{count}</bdi></h2>{children}</section>
);

type Facts = { facts: OrderFacts };
const Names = ({ facts }: Facts) => facts.products.map(({ id, name }) => name && <p key={id} className="order-name"><bdi>{name}</bdi></p>);
/** The first photos of what is in it. */
function Photos({ facts }: Facts) {
  const photos = facts.products.flatMap(({ picture }) => picture ?? []).slice(0, 3);
  return <div className="order-photos" aria-hidden="true">{photos.map((src, at) => <img key={at} src={src} alt="" onError={hideBroken} width={88} height={110} loading="lazy" />)}</div>;
}
function Amount({ facts: { status, amounts, abroad } }: Facts) {
  const { lang } = useLang();
  const courier = status.key === 'shipped' ? amounts.courier : null, words = ORDER_WORDS[lang];
  return (
    <div className="order-amount">
      <strong><Money amount={amounts.total} /></strong>
      {courier !== null && <p className="fine"><Money amount={courier} /> {abroad ? words.shippingPrice : words.courierLater}</p>}
    </div>
  );
}
function Open({ facts }: Facts) {
  const { lang } = useLang();
  return <Link className="quiet" to={`/orders/${facts.id}`} aria-label={ORDER_WORDS[lang].viewNamed(facts.number)}>{ORDER_WORDS[lang].view}</Link>;
}

function CurrentOrder({ order }: { order: Order }) {
  const { lang } = useLang();
  const facts = orderFacts(order, lang);
  return (
    <li className="panel order-now">
      <div className="order-top">
        <Photos facts={facts} />
        <div className="order-words">
          <p className="order-number"><bdi dir="ltr">{facts.number}</bdi></p>
          <Names facts={facts} />
          <p className="fine">{dayOf(facts.placedOn, lang)} · {counted(facts.units, lang, PIECES, ['product', 'products'])}</p>
        </div>
        <div className="order-end"><Amount facts={facts} /><Open facts={facts} /></div>
      </div>
      <Stages stages={facts.stages} label={ORDER_WORDS[lang].stagesNow(facts.status.text)} />
    </li>
  );
}

function PastOrder({ order }: { order: Order }) {
  const { lang } = useLang();
  const facts = orderFacts(order, lang), words = ORDER_WORDS[lang], { delivered, day } = facts.over, { key, text } = facts.status;
  return (
    <li className="order-top order-past">
      <Photos facts={facts} />
      <div className="order-words">
        <p className="order-number"><bdi dir="ltr">{facts.number}</bdi> <span className="badge" data-tone={key === 'completed' ? 'good' : key === 'returned' ? undefined : 'bad'}>{text}</span></p>
        <Names facts={facts} />
        <p className="fine">{delivered ? words.deliveredOn : words.placedOn}: {dayOf(day, lang)} · {counted(facts.units, lang, PIECES, ['product', 'products'])}</p>
        <StoreRatingRow order={order} />
      </div>
      <div className="order-end"><Amount facts={facts} /><Open facts={facts} /></div>
    </li>
  );
}
