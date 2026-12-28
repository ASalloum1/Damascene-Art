import { tr } from '../reports/reportFormat.js';
import { formatCurrency } from '../staffCurrency.mjs';
import { dateTimeText } from '../staffDateTime.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import t from '../ui/table.module.css';
import { CATEGORIES, labelOf } from './invoices.mjs';
import s from './expenses.module.css';

/**
 * What a branch paid from its till, besides its vendors.
 *
 * @param {function} [trailOf] — draws the corrections of an expense under its name
 * @param {function} [actionOf] — draws the admin's button at the row's end
 */
export default function ExpensesTable({ expenses, english, withStore, trailOf, actionOf }) {
  const say = tr(english);
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${t.sticky} ${s.expenses}`}>
          <thead>
            <tr>
              <th scope="col">{say('المصروف', 'Expense')}</th>
              <th scope="col">{say('التصنيف', 'Category')}</th>
              {withStore ? <th scope="col">{say('المتجر', 'Store')}</th> : null}
              <th scope="col">{say('تاريخ الدفع', 'Paid on')}</th>
              <th scope="col" className={t.end}>{say('المبلغ المدفوع', 'Amount paid')}</th>
              {actionOf ? <th scope="col"><span className="visually-hidden">{say('التصحيح', 'Correction')}</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {expenses.map((expense) => (
              <tr key={expense.id}>
                <th scope="row">
                  <bdi>{expense.displayDescription}</bdi>
                  <small className={s.under}><bdi dir="ltr">{expense.expense_number}</bdi></small>
                  {trailOf?.(expense)}
                </th>
                <td>{labelOf(CATEGORIES, expense.category, english)}</td>
                {withStore ? <td><bdi>{storeDisplayName(expense.store, english)}</bdi></td> : null}
                <td><time dateTime={expense.paid_at}>{dateTimeText(expense.paid_at, english)}</time></td>
                <td className={t.end}><bdi dir="ltr">{formatCurrency(expense.amount)}</bdi></td>
                {actionOf ? <td className={t.edge}>{actionOf(expense)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
