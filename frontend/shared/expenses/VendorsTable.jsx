import { isolatedList } from '../inlineValue.jsx';
import { pressedRow } from '../pressedRow.mjs';
import { tr } from '../reports/reportFormat.js';
import { formatCurrency } from '../staffCurrency.mjs';
import t from '../ui/table.module.css';
import s from './expenses.module.css';

/**
 * Every vendor once, the one who is owed most on top. A row shows that vendor's invoices.
 *
 * @param {function} [storesOf] — the names of the branches that buy from a vendor, for the admin
 * @param {function} onOpen — takes the vendor
 */
export default function VendorsTable({ vendors, english, storesOf, onOpen }) {
  const say = tr(english);
  const rows = vendors.toSorted((a, b) => Number(b.outstanding_amount) - Number(a.outstanding_amount));
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${t.sticky} ${t.opens}`}>
          <thead>
            <tr>
              <th scope="col">{say('التاجر', 'Vendor')}</th>
              {storesOf ? <th scope="col" className={s.wide}>{say('الفروع المرتبطة', 'Branches')}</th> : null}
              <th scope="col" className={t.end}>{say('الفواتير', 'Invoices')}</th>
              <th scope="col" className={t.end}>{say('مدفوع', 'Paid')}</th>
              <th scope="col" className={t.end}>{say('مستحق', 'Due')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((vendor) => (
              <tr key={vendor.id} onClick={(event) => { if (pressedRow(event)) onOpen(vendor); }}>
                <th scope="row">
                  <button type="button" className={t.open} onClick={() => onOpen(vendor)} aria-label={english ? `Invoices from ${vendor.name}` : `فواتير ${vendor.name}`}><bdi>{vendor.name}</bdi></button>
                </th>
                {storesOf ? <td className={s.wide}>{isolatedList(storesOf(vendor), say('، ', ', '))}</td> : null}
                <td className={t.end}>{vendor.invoice_count}</td>
                <td className={t.end}><bdi dir="ltr">{formatCurrency(vendor.paid_amount)}</bdi></td>
                <td className={t.end}><span className={Number(vendor.outstanding_amount) > 0 ? s.owed : s.settled}><bdi dir="ltr">{formatCurrency(vendor.outstanding_amount)}</bdi></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
