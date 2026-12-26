import { tr } from '../reports/reportFormat.js';
import { formatCurrency } from '../staffCurrency.mjs';
import { dateTimeText } from '../staffDateTime.mjs';
import t from '../ui/table.module.css';
import s from './expenses.module.css';

/** The cash a movement took out, and what it was for. The words of a search look through the same three. */
export function cashOutRows({ treasury_movements: movements = [], invoices = [] } = {}, expenses) {
  const expenseById = new Map(expenses.map((expense) => [expense.id, expense]));
  const invoiceByPayment = new Map(invoices.flatMap((invoice) => (invoice.payments ?? []).map((payment) => [payment.id, invoice])));
  return movements.map((movement) => ({
    ...movement,
    expense: movement.source_type === 'store_expense' ? expenseById.get(movement.source_id) : null,
    invoice: movement.source_type === 'vendor_invoice_payment' ? invoiceByPayment.get(movement.source_id) : null,
    isExpense: movement.source_type === 'store_expense',
  }));
}

/**
 * Cash that left the till for vendors and expenses, one line for each entry.
 *
 * @param {number} [total] — the server's sum of all the rows; leave it out while a search hides some of them
 * @param {function} [storeOf] — the name of a movement's branch, for the admin
 */
export default function CashOutTable({ rows, total, english, storeOf }) {
  const say = tr(english);
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${t.sticky} ${s.expenses}`}>
          <thead>
            <tr>
              <th scope="col">{say('المرجع', 'Reference')}</th>
              <th scope="col">{say('الحركة', 'Movement')}</th>
              {storeOf ? <th scope="col">{say('الفرع', 'Branch')}</th> : null}
              <th scope="col">{say('تاريخ الدفع', 'Paid on')}</th>
              <th scope="col" className={t.end}>{say('المبلغ الخارج', 'Cash out')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  <bdi>{row.isExpense ? row.expense?.displayDescription ?? '—' : row.invoice?.vendor?.name ?? '—'}</bdi>
                  <small className={s.under}><bdi dir="ltr">{(row.isExpense ? row.expense?.expense_number : row.invoice?.invoice_number) ?? '—'}</bdi></small>
                </th>
                <td>{row.isExpense ? say('مصروف', 'Expense') : say('دفعة تاجر', 'Vendor payment')}</td>
                {storeOf ? <td><bdi>{storeOf(row)}</bdi></td> : null}
                <td><time dateTime={row.posted_at}>{dateTimeText(row.posted_at, english)}</time></td>
                <td className={t.end}><bdi dir="ltr">{formatCurrency(Math.abs(row.signed_amount))}</bdi></td>
              </tr>
            ))}
          </tbody>
          {total == null ? null : (
            <tfoot>
              <tr>
                <th scope="row" colSpan={storeOf ? 4 : 3}>{say('إجمالي الخروج النقدي', 'Total cash out')}</th>
                <td className={t.end}><bdi dir="ltr">{formatCurrency(total)}</bdi></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
