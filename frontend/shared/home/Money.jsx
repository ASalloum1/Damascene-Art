import { Calculator, FileText } from 'lucide-react';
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
const BADGE = { neutral: 'default', success: 'success', warning: 'warning', danger: 'danger' };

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
    ['transit', say('بالطريق إليك، فوق المستحق', 'On its way, on top of this'), receivables?.in_transit_amount],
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
  const transit = receivables.reduce((sum, branch) => sum + (toCents(branch.in_transit_amount) ?? 0), 0);
  return (
    <table className={`${t.table} ${s.dues}`} data-testid="branch-receivables-table">
      <thead>
        <tr>
          <th scope="col">{say('الفرع', 'Branch')}</th>
          <th scope="col" className={t.end}>{say('المستحق له', 'Owed')}</th>
          <th scope="col" className={t.end}>{say('بالطريق إليه', 'On its way')}</th>
          <th scope="col"><span className="visually-hidden">{say('إجراء', 'Action')}</span></th>
        </tr>
      </thead>
      <tbody>
        {receivables.map((branch) => (
          <tr key={branch.store_id}>
            <th scope="row"><bdi>{branch.store_name}</bdi></th>
            <td className={t.end}>
              <Cents>{branchDueCents(branch)}</Cents>
              {toCents(branch.under_review_amount) > 0
                ? <small className={s.under}>{isolateMoney(say(`منها ${formatMoney(branch.under_review_amount)} قيد التحقق`, `${formatMoney(branch.under_review_amount)} of it under verification`))}</small>
                : null}
            </td>
            <td className={t.end}><bdi dir="ltr">{formatMoney(branch.in_transit_amount)}</bdi></td>
            <td className={t.edge}>
              <Button size="sm" variant="outline" disabled={!(toCents(branch.available_amount) > 0)} data-testid={`pay-branch-${branch.store_id}`} onClick={() => onPay(branch.store_id)}>
                {say('إرسال دفعة', 'Send payment')}
              </Button>
            </td>
          </tr>
        ))}
        {receivables.length === 0 ? <tr><td colSpan={4}>{say('لا فروع حضورية بعد.', 'No branches yet.')}</td></tr> : null}
      </tbody>
      {receivables.length > 1 ? (
        <tfoot>
          <tr>
            <th scope="row">{say('المجموع', 'Total')}</th>
            <td className={t.end}><Cents>{total}</Cents></td>
            <td className={t.end}><Cents>{transit}</Cents></td>
            <td />
          </tr>
        </tfoot>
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

