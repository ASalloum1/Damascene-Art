import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { pressedRow } from '../pressedRow.mjs';
import { tr } from '../reports/reportFormat.js';
import { formatCurrency } from '../staffCurrency.mjs';
import { fullDateText } from '../staffDateTime.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import t from '../ui/table.module.css';
import { canPay, daysOwed, isOwed, isPaid, labelOf, STATUS, STATUS_BADGE } from './invoices.mjs';
import s from './expenses.module.css';

const Money = ({ children }) => <bdi dir="ltr">{formatCurrency(children)}</bdi>;

/**
 * The vendors' invoices, what is owed on top. A row opens its invoice beside the list.
 *
 * @param {Array<object>} invoices — in the order of `owedFirst`
 * @param {number} [openId]
 * @param {function} onOpen — takes the invoice's id
 * @param {function} [onPay] — a manager pays from the row; the dialog opens with what is left
 * @param {boolean} [withStore] — the invoices of more than one branch
 */
export default function InvoicesTable({ invoices, english, openId, onOpen, onPay, withStore }) {
  const [now] = useState(() => Date.now());
  const say = tr(english);
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${t.sticky} ${t.opens} ${s.invoices}`} aria-label={say('قائمة الفواتير', 'Invoice list')}>
          <thead>
            <tr>
              <th scope="col">{say('التاجر', 'Vendor')}</th>
              {withStore ? <th scope="col">{say('الفرع', 'Branch')}</th> : null}
              <th scope="col" className={s.wide}>{say('استلام البضاعة', 'Goods received')}</th>
              <th scope="col">{say('الحالة', 'Status')}</th>
              <th scope="col" className={`${t.end} ${s.wide}`}>{say('إجمالي الفاتورة', 'Invoice total')}</th>
              <th scope="col" className={`${t.end} ${s.wide}`}>{say('المدفوع', 'Paid')}</th>
              <th scope="col" className={t.end}>{say('المتبقي', 'Still due')}</th>
              {onPay ? <th scope="col"><span className="visually-hidden">{say('الإجراء', 'Action')}</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => {
              const { id, vendor, invoice_number: number } = invoice;
              const owed = isOwed(invoice);
              const age = owed ? daysOwed(invoice, now, english) : null;
              const store = withStore ? storeDisplayName(invoice.store, english) : null;
              return (
                <tr key={id} data-selected={openId === id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(id); }}>
                  <th scope="row">
                    <button type="button" className={t.open} data-invoice={id} onClick={() => onOpen(id)}
                      aria-label={english ? `Open invoice ${number} from ${vendor.name}${store ? `, ${store}` : ''}` : `فتح فاتورة ${vendor.name} ${number}${store ? ` ${store}` : ''}`}>
                      <bdi>{vendor.name}</bdi>
                    </button>
                    <small className={s.under}><bdi dir="ltr">{number}</bdi></small>
                  </th>
                  {withStore ? <td><bdi>{store}</bdi></td> : null}
                  <td className={s.wide}><time dateTime={invoice.received_at}>{fullDateText(invoice.received_at)}</time>{age ? <small className={s.under}>{age}</small> : null}</td>
                  <td><Badge variant={STATUS_BADGE[invoice.status]} text={labelOf(STATUS, invoice.status, english)} /></td>
                  <td className={`${t.end} ${s.wide}`}>
                    <Money>{invoice.total_amount}</Money>
                    {Number(invoice.discount_amount) > 0 ? <small className={s.under}>{say('منها حسم', 'incl. discount')} <Money>{invoice.discount_amount}</Money></small> : null}
                  </td>
                  <td className={`${t.end} ${s.wide}`}><Money>{invoice.paid_amount}</Money></td>
                  <td className={t.end}><span className={owed ? s.owed : s.settled}><Money>{invoice.remaining_amount}</Money></span>{isPaid(invoice) ? <small className={s.under}>{say('مدفوعة بالكامل', 'Paid in full')}</small> : null}</td>
                  {onPay ? (
                    <td className={t.edge}>
                      {canPay(invoice) ? <Button size="sm" variant="outline" icon={Banknote} onClick={() => onPay(invoice)}>{say('تسجيل دفعة', 'Record payment')}</Button> : null}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
