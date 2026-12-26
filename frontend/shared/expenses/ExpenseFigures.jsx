import { useState } from 'react';
import { tr } from '../reports/reportFormat.js';
import { formatCurrency } from '../staffCurrency.mjs';
import Hint from '../ui/Hint.jsx';
import f from '../ui/figures.module.css';
import { owedText } from './invoices.mjs';

/**
 * What is owed to the vendors, then what was paid. The sums come from the server.
 *
 * @param {object} [totals] — null until the records are known: the strip then shows dashes, not zeros
 * @param {Array<object>} invoices — all of them, not only the found ones
 * @param {boolean} [everywhere] — the figures cover every branch
 */
export default function ExpenseFigures({ totals, invoices, english, everywhere }) {
  const [now] = useState(() => Date.now());
  const say = tr(english);
  const about = say('ما هذا الرقم؟', 'What is this figure?');
  const owed = totals ? owedText(invoices, now, english) ?? say('لا شيء مستحق', 'Nothing is due') : null;
  const money = (value) => <dd><bdi dir="ltr">{value == null ? '—' : formatCurrency(value)}</bdi></dd>;
  return (
    <section aria-label={say('ملخص المصاريف والتجار', 'Expense and vendor summary')}>
      <dl className={f.strip}>
        <div className={f.figure}>
          <dt>{everywhere ? say('مستحق عبر الفروع', 'Due across branches') : say('مستحق للتجار', 'Due to vendors')} <Hint label={about}>{say('الرصيد المتبقي على كل الفواتير بعد الدفعات والحسومات.', 'The remaining balance of all invoices after payments and discounts.')}</Hint></dt>
          {money(totals?.vendor_outstanding)}
          {owed ? <small>{owed}</small> : null}
        </div>
        <div className={f.figure}>
          <dt>{say('مدفوع للتجار', 'Paid to vendors')} <Hint label={about}>{say('إجمالي الدفعات الفعلية على الفواتير.', 'The total of actual payments on the invoices.')}</Hint></dt>
          {money(totals?.vendor_paid)}
        </div>
        <div className={f.figure}>
          <dt>{everywhere ? say('مصاريف الفروع', 'Branch expenses') : say('مصاريف الفرع', 'Store expenses')} <Hint label={about}>{say('المصاريف المدفوعة نقداً من الخزينة، من دون دفعات التجار.', 'Expenses paid in cash from the till, without the vendor payments.')}</Hint></dt>
          {money(totals?.expenses_paid)}
        </div>
      </dl>
    </section>
  );
}
