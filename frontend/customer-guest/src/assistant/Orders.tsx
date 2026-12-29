import { countWords } from '@shared/countWords.mjs';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { photo } from '../lib/api';
import { shortDay } from '../lib/date';
import { useLang, type Lang } from '../lib/lang';
import { photoProps } from '../lib/picture';
import { WORDS } from '../my-orders/words';
import { productName, useOrders, type Order } from '../orders/orders';
import type { ChoiceRow } from './chat';
import { ORDER_WORDS } from '../orders/words';
import '../styles/assistant-products.css';
import '../styles/assistant-orders.css';

/**
 * The orders that an answer is about, a row each. The customer's own list says what is in them and where they are now, so a
 * conversation opened again days later shows no old stage. The browser keeps the ids of the orders, and the words of the answer.
 */
type Entry = Pick<ChoiceRow, 'order_id'> & Partial<ChoiceRow>;
type Props = { ids?: number[]; entries?: Entry[]; choose?: (index: number) => void; className?: string };

export function Orders({ ids, entries, ...props }: Props) {
  const rows = entries ?? ids?.map((order_id) => ({ order_id })) ?? [];
  if (entries?.every((row) => row.preview)) return <Rows entries={entries} {...props} />;
  return <SavedOrders entries={rows} {...props} />;
}

function SavedOrders({ entries = [], className = '', choose }: Props) {
  const { t, lang } = useLang(), { data, failed, busy, retry } = useOrders();
  if (failed && !data) return <p className={`as-gone ${className}`} role="alert">{ORDER_WORDS[lang].failedAll}. <button type="button" className="link" onClick={retry}>{t('حاول مجدداً', 'Try again')}</button></p>;
  return <Rows entries={entries} orders={data} busy={busy} className={className} choose={choose} />;
}

function Rows({ entries = [], orders, busy, className, choose }: Props & { orders?: Order[]; busy?: boolean }) {
  const { lang } = useLang();
  return <ul className={className}>{entries.map(({ order_id, line_id, preview }, index) => {
    const order = orders?.find((one) => one.id === order_id);
    const line = line_id ? order?.product_carts.find((item) => item.id === line_id) : order?.product_carts[0];
    const row = preview ?? (order && {
      name: line ? productName(line, lang) : '', image: line?.product?.image ?? null,
      order_number: order.order_number, status: order.status, delivered_at: order.delivered_at,
    });
    if (!row && !busy) return null;
    return <li key={`${order_id}-${line_id}`}>{row
      ? <Row row={row} order={line_id ? undefined : order} id={order_id} choose={choose && (() => choose(index))} />
      : <span className="as-product as-order" aria-hidden="true"><i /></span>}</li>;
  })}</ul>;
}

/** Where the order is, in the words of its own page. One that has come says on which day. */
function placeOf(order: NonNullable<ChoiceRow['preview']>, lang: Lang) {
  const { stage, over } = WORDS[lang], day = order.delivered_at;
  if (order.status === 'completed' && day) return lang === 'ar' ? `وصلك يوم ${shortDay(day, lang)}` : `It arrived on ${shortDay(day, lang)}`;
  return { ...stage, ...over }[order.status]?.name;
}

function Row({ row, id, order, choose }: { row: NonNullable<ChoiceRow['preview']>; id: number; order?: Order; choose?: () => void }) {
  const { t, lang, dir } = useLang(), picture = row.image && photo(row.image), Open = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const contents = (
    <>
      {/* An order keeps the address its photo had then. When the file is gone, the row stands without it. */}
      {picture && <i><img {...photoProps(picture, '76px', ({ currentTarget }) => { currentTarget.parentElement!.hidden = true; })} alt="" width={76} height={84} /></i>}
      <span>{row.name && <bdi>{row.name}</bdi>}<b>{placeOf(row, lang)}</b><small><bdi dir="ltr">{row.order_number}</bdi>{order && order.product_carts.length > 1 && <>{t('، ', ', ')}{countWords('product', order.items_count, lang)}</>}</small></span>
      <Open aria-hidden />
    </>
  );
  return choose ? <button type="button" className="as-product as-order" onClick={choose}>{contents}</button>
    : <Link className="as-product as-order" to={`/orders/${id}`}>{contents}</Link>;
}
