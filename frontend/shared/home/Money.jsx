import { ArrowLeft, Calculator, FileText } from 'lucide-react';
import { describeCashCountStatus, formatMoney, toCents } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { branchDueCents } from '../reports/receivablesModel.js';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import Hint from '../ui/Hint.jsx';
import t from '../ui/table.module.css';
import { centsText, signedCentsText, tillSum } from './homeModel.mjs';
import { useHome } from './homeContext.js';
import s from './Home.module.css';

export const Cents = ({ children }) => <bdi dir="ltr">{centsText(children)}</bdi>;
/** The name of a figure that has a page behind it. The small arrow says so before the pointer is on it. */
export function FigureLink({ children, ...props }) {
  return <button type="button" className={s.figureLink} {...props}><span>{children}</span><ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" /></button>;
}

const BADGE = { neutral: 'default', calm: 'calm', success: 'success', warning: 'warning', danger: 'danger' };

export function CountState({ site, testId }) {
  const { lang } = useHome();
  const status = describeCashCountStatus(site, lang);
  return <span data-testid={testId}><Badge variant={BADGE[status.tone]} text={isolateMoney(status.pill)} /></span>;
}

export function TillButtons({ site, onCount, onStatement }) {
  const { t: say } = useHome();
  return (
    <div className={s.buttons}>
      <Button variant="outline" size="sm" icon={Calculator} data-testid="open-cash-count-popup" onClick={() => onCount(site.store_id)}>{say('عدّ الخزينة', 'Count the till')}</Button>
      <Button variant="ghost" size="sm" icon={FileText} data-testid="open-treasury-popup" onClick={() => onStatement(site.store_id)}>{say('الكشف', 'Statement')}</Button>
    </div>
  );
}

/** The till as one sum: every line of the day, then what must be in the drawer. The lines always add up to it. */
export function TillLines({ site, lang }) {
  const say = (ar, en) => (lang === 'en' ? en : ar);
  const { total, lines } = tillSum(site, lang);
  return (
    <dl className={s.sum}>
      {lines.map(({ key, label, cents }) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd><bdi dir="ltr">{key === 'opening' ? centsText(cents) : signedCentsText(cents)}</bdi></dd>
        </div>
      ))}
      <div className={s.sumTotal}>
        <dt>{say('في الخزينة الآن', 'In the till now')}</dt>
        <dd data-testid="rail-calculated-treasury"><Cents>{total}</Cents></dd>
      </div>
    </dl>
  );
}

/** What the online store owes this branch, and where the rest of its money is. */
export function OwedToBranch({ receivables }) {
  const { t: say } = useHome();
  const parts = [
    ['available', say('جاهز للتسديد', 'Ready to be paid'), receivables?.available_amount, true],
    ['review', say('قيد التحقق', 'Under verification'), receivables?.under_review_amount],
    ['transit', say('بالطريق إليك، غير محسوب هنا', 'On its way, not counted here'), receivables?.in_transit_amount],
  ].filter(([, , amount, always]) => always || toCents(amount) > 0);
  return (
    <dl className={s.sum}>
      <div className={s.sumTotal} data-first="">
        <dt>{say('لك عند الأونلاين', 'Online owes you')}</dt>
        <dd><Cents>{branchDueCents(receivables)}</Cents></dd>
      </div>
      {parts.map(([key, label, amount]) => <div key={key}><dt>{label}</dt><dd><bdi dir="ltr">{formatMoney(amount)}</bdi></dd></div>)}
    </dl>
  );
}

/** What the online store owes each branch, with the payment on the row. The column adds up to its foot. */
export function BranchDues({ receivables, onPay }) {
  const { t: say } = useHome();
  const total = receivables.reduce((sum, branch) => sum + branchDueCents(branch), 0);
  if (receivables.length === 0) return <p className={s.nothing}>{say('لا فروع حضورية بعد.', 'No branches yet.')}</p>;
  return (
    <table className={`${t.table} ${s.dues}`} data-testid="branch-receivables-table">
      <thead className="visually-hidden">
        <tr><th scope="col">{say('الفرع', 'Branch')}</th><th scope="col">{say('المستحق له', 'Owed')}</th><th scope="col">{say('إجراء', 'Action')}</th></tr>
      </thead>
      <tbody>
        {receivables.map((branch) => {
          const aside = [
            toCents(branch.under_review_amount) > 0 && say(`منها ${formatMoney(branch.under_review_amount)} قيد التحقق`, `${formatMoney(branch.under_review_amount)} of it under verification`),
            toCents(branch.in_transit_amount) > 0 && say(`بالطريق إليه ${formatMoney(branch.in_transit_amount)}`, `${formatMoney(branch.in_transit_amount)} on its way`),
          ].filter(Boolean);
          return (
            <tr key={branch.store_id}>
              <th scope="row"><bdi>{branch.store_name}</bdi>{aside.map((text) => <small key={text}>{isolateMoney(text)}</small>)}</th>
              <td className={t.end}><Cents>{branchDueCents(branch)}</Cents></td>
              <td className={t.edge}>
                <Button size="sm" variant="outline" disabled={!(toCents(branch.available_amount) > 0)} data-testid={`pay-branch-${branch.store_id}`} onClick={() => onPay(branch.store_id)}>
                  {say('إرسال دفعة', 'Send payment')}
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
      {receivables.length > 1 ? (
        <tfoot><tr><th scope="row">{say('المجموع', 'Total')}</th><td className={t.end}><Cents>{total}</Cents></td><td /></tr></tfoot>
      ) : null}
    </table>
  );
}

export function CardHead({ id, title, help, children }) {
  return (
    <div className={s.cardHead}>
      <h2 id={id}>{title}</h2>
      {help ? <Hint label={title}>{help}</Hint> : null}
      {children ? <div className={s.cardEnd}>{children}</div> : null}
    </div>
  );
}

