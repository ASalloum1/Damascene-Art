import { formatMoney, formatNumber } from '../../format.js';
import { ORDERS_COPY, receiptRows } from '../orderCopy.js';
import styles from './TableReceipt.module.css';

export function TableReceipt({ lines, order, lang }) {
  const copy = ORDERS_COPY[lang];
  const arabic = lang === 'ar';
  return (
    <section className={styles.receipt} aria-labelledby="order-c-products">
      <h2 id="order-c-products">{copy.products}</h2>
      <table className={styles.table} aria-labelledby="order-c-products">
        <thead>
          <tr>
            <th scope="col">{arabic ? 'المنتج' : 'Product'}</th>
            <th scope="col">{arabic ? 'الكمية' : 'Quantity'}</th>
            <th scope="col">{arabic ? 'سعر الوحدة' : 'Unit price'}</th>
            <th scope="col">{copy.total}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id}>
              <th scope="row">
                <div className={styles.product}>
                  {line.image ? <img src={line.image} width="72" height="72" alt="" loading="lazy" /> : null}
                  <bdi>{line.name}</bdi>
                </div>
              </th>
              <td className="tabular">{formatNumber(line.count, lang)}</td>
              <td><bdi dir="ltr" className="tabular">{formatMoney(line.unit, lang)}</bdi></td>
              <td><bdi dir="ltr" className="tabular">{formatMoney(line.sum, lang)}</bdi></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={4}><h2 id="order-c-summary">{copy.summary}</h2></th>
          </tr>
          {receiptRows(order, lang).map((row) => (
            <tr key={row.key}>
              <th scope="row" colSpan={3}>{row.label}</th>
              <td><bdi dir="ltr" className="tabular">{formatMoney(row.value, lang)}</bdi></td>
            </tr>
          ))}
          <tr>
            <th scope="row" colSpan={3}>{copy.total}</th>
            <td><bdi dir="ltr" className="tabular">{formatMoney(order.total_price, lang)}</bdi></td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
