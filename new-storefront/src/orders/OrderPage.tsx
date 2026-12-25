import { ArrowLeft, ArrowRight, Ban } from 'lucide-react';
import { Link } from 'react-router';
import { counted, PIECES } from '../lib/count';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import type { OrderFacts } from './orderFacts';
import type { Order } from './orders';
import { Return } from './Return';
import { Stages } from './Stages';
import { useInvoice } from './useInvoice';
import { useOneOrder } from './useOneOrder';
import { ORDER_WORDS } from './words';

export function OrderPage({ id }: { id: number }) {
  const { lang } = useLang();
  const words = ORDER_WORDS[lang];
  const { state, order, facts, problem, retry } = useOneOrder(id);
  const Back = lang === 'ar' ? ArrowRight : ArrowLeft;
  return (
    <div className="page order">
      <Link className="link order-back" to="/orders"><Back aria-hidden /> {words.back}</Link>
      {state === 'missing' ? <Empty action={<Link className="solid" to="/orders">{words.back}</Link>}><h1>{words.missing}</h1><p>{words.missingHint}</p></Empty>
        : order && facts ? <Details order={order} facts={facts} />
          : state === 'failed' ? <Failed onRetry={retry}><strong>{words.failed}.</strong> {problem}</Failed>
            : <Waiting text={words.loading} />}
    </div>
  );
}

function Details({ order, facts }: { order: Order; facts: OrderFacts }) {
  const { lang } = useLang();
  const words = ORDER_WORDS[lang], { status, amounts, payment, address } = facts;
  return (
    <>
      <PageHead title={<>{words.order} <bdi dir="ltr">{facts.number}</bdi></>} side={facts.canSendInvoice && <Invoice id={facts.id} />}>
        <p>{dayOf(facts.placedOn, lang)} · {counted(facts.units, lang, PIECES, ['product', 'products'])} · <Money amount={amounts.total} /></p>
      </PageHead>
      {facts.stopped
        ? <div className="panel order-stopped" role="status"><Ban aria-hidden /><div><p><strong>{words.stopped(status.text)}</strong></p><p>{words.stoppedHint}</p></div></div>
        : <div className="panel"><Stages wide stages={facts.stages} label={words.stagesNow(status.text)} /></div>}
      <div className="cart-in order-in">
        <div className="order-parts">
          <section aria-labelledby="order-products">
            <h2 id="order-products">{words.products}</h2>
            <ul>{facts.products.map(({ id, name, picture, quantity, each, sum, returned }) => (
              <li key={id} className="line order-line">
                <span className="line-picture">{picture && <img src={picture} alt="" onError={hideBroken} width={112} height={140} loading="lazy" />}</span>
                <div className="line-words">
                  <p className="order-name"><bdi>{name}</bdi></p>
                  <p className="fine">{words.quantity}: <bdi>{quantity}</bdi>{quantity > 1 && <> · <Money amount={each} /> {words.each}</>}</p>
                  {returned > 0 && <p><span className="badge">{words.returned}: <bdi>{returned}</bdi></span></p>}
                </div>
                <strong className="order-sum"><Money amount={sum} /></strong>
              </li>
            ))}</ul>
          </section>
          <section aria-labelledby="order-delivery">
            <h2 id="order-delivery">{words.deliveryAndPayment}</h2>
            <dl className="order-facts">
              {payment && <div><dt>{words.payment}</dt><dd><bdi>{payment}</bdi></dd></div>}
              {address !== null && <div><dt>{words.address}</dt><dd><bdi>{address}</bdi></dd></div>}
            </dl>
          </section>
          {facts.returns && <Return order={order} />}
        </div>
        <Receipt facts={facts} />
      </div>
    </>
  );
}

function Receipt({ facts: { amounts, abroad } }: { facts: OrderFacts }) {
  const { lang } = useLang();
  const words = ORDER_WORDS[lang];
  const row = (name: string, amount: number, total = false) => <div className={total ? 'bill-total' : undefined}><dt>{name}</dt><dd><Money amount={amount} /></dd></div>;
  return (
    <aside className="bill" aria-labelledby="order-bill">
      <h2 id="order-bill">{words.amounts}</h2>
      <dl>
        {row(words.subtotal, amounts.products)}
        {amounts.discount !== null && row(words.discount, -amounts.discount)}
        {amounts.shipping !== null && row(words.shipping, amounts.shipping)}
        {amounts.wrapping !== null && row(words.wrapping, amounts.wrapping)}
        {amounts.courier === null || amounts.withCourier === null ? row(words.total, amounts.total, true) : (
          // The order's own total stays the products after the discount.
          <>
            {row(words.orderTotal, amounts.total, true)}
            {row(abroad ? words.shipping : words.toCourier, amounts.courier)}
            {row(words.grandTotal, amounts.withCourier, true)}
          </>
        )}
      </dl>
    </aside>
  );
}

function Invoice({ id }: { id: number }) {
  const { lang } = useLang();
  const { busy, send } = useInvoice(id);
  return <button className="outline" onClick={send} disabled={busy}>{busy ? ORDER_WORDS[lang].sendingInvoice : ORDER_WORDS[lang].sendInvoice}</button>;
}
