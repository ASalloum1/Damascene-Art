import { countWords } from './countWords.mjs';
import { productCode } from './productCode.mjs';
import { isLineOpen, qtyText } from './productRequestLabels.js';
import { lineStateBadge } from './requestWords.mjs';
import { TransferStatus } from './StockTransferParts.jsx';
import { storeDisplayName } from './storeDisplayName.mjs';
import Badge from './ui/Badge.jsx';
import Thumb from './ui/Thumb.jsx';
import table from './ui/table.module.css';
import styles from './restockLine.module.css';

/**
 * One product of a refill request (#86): what was asked, what was sent for it, and where each transfer is.
 *
 * @param {boolean} [own] — the reader runs the place that asked
 * @param {function} [onOpenTransfer] — takes a transfer's id
 * @param {React.ReactNode} children — the decisions of the one who reviews it
 */
export default function RestockLineSummary({ line, english, imageSrc, own = false, onOpenTransfer, children }) {
  const tx = (ar, en) => (english ? en : ar);
  const name = line.product?.name || tx('بطاقة منتج', 'Product card');
  const fact = (label, value) => <li>{label}: <strong>{value}</strong></li>;

  return (
    <section className={styles.line} role="group" aria-label={english ? `Restock line: ${name}` : `بند التعبئة: ${name}`}>
      <div className={styles.head}>
        <Thumb src={imageSrc} size={48} />
        <div>
          <h3><bdi>{name}</bdi></h3>
          <p>
            {line.product?.id ? <><bdi dir="ltr">{productCode(line.product.id)}</bdi> · </> : null}
            {line.current_balance > 0
              ? tx(`${own ? 'رصيدك الآن' : 'عند الجهة الطالبة الآن'} ${countWords('piece', line.current_balance, 'ar')}`, `${countWords('piece', line.current_balance, 'en')} ${own ? 'in stock' : 'there'} now`)
              : tx(own ? 'لا رصيد عندك' : 'لا رصيد عند الجهة الطالبة', own ? 'None in stock now' : 'None there now')}
          </p>
        </div>
        <Badge {...lineStateBadge(line, english)} />
      </div>

      <ul className={styles.facts}>
        {fact(tx('المطلوب', 'Requested'), line.quantity == null ? tx('بلا كمية (تقدير المدير)', 'No qty (Manager decides)') : qtyText(line.quantity, english))}
        {line.transferred_quantity > 0 ? fact(tx('المحوّل', 'Transferred'), qtyText(line.transferred_quantity, english)) : null}
        {line.received_quantity > 0 ? fact(tx('المستلم فعلياً', 'Received'), qtyText(line.received_quantity, english)) : null}
        {line.transferred_quantity > 0 && line.remaining_quantity > 0 && isLineOpen(line) ? fact(tx('المتبقي', 'Remaining'), qtyText(line.remaining_quantity, english)) : null}
        {line.closed_quantity > 0 ? fact(tx('المتبقي المغلق', 'Closed unmet'), qtyText(line.closed_quantity, english)) : null}
      </ul>

      {line.allocations?.length ? (
        <ul className={`${styles.transfers} ${table.opens}`} aria-label={tx('تحويلات البند', 'Transfers of this line')}>
          {line.allocations.map(({ id, quantity, source, transfer }) => (
            <li key={id}>
              {onOpenTransfer
                ? <button type="button" className={table.open} onClick={() => onOpenTransfer(transfer.id)}><bdi dir="ltr">{transfer.reference}</bdi></button>
                : <bdi dir="ltr">{transfer.reference}</bdi>}
              <span>{qtyText(quantity, english)} {tx('من', 'from')} <bdi>{storeDisplayName(source, english)}</bdi></span>
              <TransferStatus transfer={transfer} english={english} />
            </li>
          ))}
        </ul>
      ) : null}

      {line.close_reason ? <p className={styles.reason}>{tx('سبب الإغلاق', 'Close reason')}: <strong><bdi>{line.close_reason}</bdi></strong></p> : null}

      {children}
    </section>
  );
}
