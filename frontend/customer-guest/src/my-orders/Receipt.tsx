import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken, photoProps } from '../lib/picture';
import type { OrderFacts } from '../orders/orderFacts';
import { useInvoice } from '../orders/useInvoice';

/** The paper of an order, torn along the cut edge of the shop. */
export const Paper = ({ children, label }: { children: ReactNode; label: string }) => <section className="mo-paper" aria-label={label}><div>{children}</div></section>;

/** What was bought, what it cost, and the way to have it by email. */
export function Receipt({ facts }: { facts: OrderFacts }) {
  const { t, lang } = useLang();
  const { busy, send } = useInvoice(facts.id), { amounts } = facts;
  const rows: [string, number | null, boolean?][] = [
    [t('المنتجات', 'Products'), amounts.discount || amounts.shipping || amounts.wrapping ? amounts.products : null], [t('الخصم', 'Discount'), amounts.discount, true],
    [t('الشحن', 'Shipping'), amounts.shipping], [t('التغليف', 'Gift wrapping'), amounts.wrapping],
  ];
  return (
    <Paper label={t('إيصال الطلب', 'Receipt')}>
      <header><p><bdi dir="ltr">{facts.number}</bdi></p><time dateTime={facts.placedOn}>{dayOf(facts.placedOn, lang)}</time></header>
      <ul className="mo-bought">{facts.products.map((one) => {
        const inside = <>{one.picture && <img {...photoProps(one.picture, '64px', hideBroken)} alt="" width={112} height={140} loading="lazy" />}<span><bdi>{one.name}</bdi>
          {one.quantity > 1 && <small><bdi dir="ltr">{one.quantity} × <Money amount={one.each} /></bdi></small>}{one.returned > 0 && <small>{t(`أُرجع منها ${one.returned}`, `${one.returned} returned`)}</small>}</span><Money amount={one.sum} /></>;
        return <li key={one.id}>{one.productId ? <Link className="spot" to={`/products/${one.productId}`}>{inside}</Link> : <div>{inside}</div>}</li>;
      })}</ul>
      <dl>{rows.map(([name, amount, less]) => amount !== null && <div key={name}><dt>{name}</dt><dd><Money amount={less ? -amount : amount} /></dd></div>)}
        <div className={amounts.courier === null ? 'mo-total' : undefined}><dt>{t('الإجمالي', 'Total')}</dt><dd><Money amount={amounts.total} /></dd></div>
        {amounts.courier !== null && <><div><dt>{facts.abroad ? t('تكلفة الشحن', 'Shipping cost') : t('الشحن (للمندوب)', 'Shipping (to the courier)')}</dt><dd><Money amount={amounts.courier} /></dd></div>
          <div className="mo-total"><dt>{t('المبلغ الكلي', 'Grand total')}</dt><dd><Money amount={amounts.withCourier!} /></dd></div></>}
      </dl>
      {facts.canSendInvoice && <button className="outline" onClick={() => void send()} aria-disabled={busy || undefined}>{busy ? t('جارٍ الإرسال…', 'Sending…') : t('أرسل الفاتورة إلى بريدي', 'Email me the invoice')}</button>}
    </Paper>
  );
}
