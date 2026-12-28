import { ArrowDownToLine, Eye } from 'lucide-react';
import { formatMoney, formatNum } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { pressedRow } from '../pressedRow.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import Button from '../ui/Button.jsx';
import t from '../ui/table.module.css';
import { storeRows, sumOf } from './homeModel.mjs';
import { useHome } from './homeContext.js';
import { CardHead, Cents, CountState } from './Money.jsx';
import s from './Home.module.css';

/** Every store of the day in one table. Its foot adds up each column, and says the same as the figures over it. */
export default function StoresTable({ sites, onAudit, onWithdraw }) {
  const { lang, t: say } = useHome();
  const rows = storeRows(sites);
  return (
    <section className={t.card} aria-labelledby="admin-sites-heading">
      <CardHead id="admin-sites-heading" title={say(`المتاجر اليوم (${formatNum(rows.length)})`, `Stores today (${formatNum(rows.length)})`)}
        help={say('صافي المبيعات هو المبيعات بعد طرح المرتجعات. مرتجع طلب الأونلاين يُطرح من مبيعات الأونلاين ولو دفعه فرع من خزينته. المستودع المركزي وخزينة الإدارة ليسا في هذا الجدول.', 'Net sales are the sales less the returns. The return of an online order is taken off the online sales, also when a branch paid it from its till. The central warehouse and the management treasury are not in this table.')} />
      <div className={t.scroll}>
        <table className={`${t.table} ${t.opens} ${s.stores}`} data-testid="admin-sites-table">
          <thead>
            <tr>
              <th scope="col">{say('المتجر', 'Store')}</th>
              <th scope="col" className={t.end}>{say('صافي المبيعات', 'Net sales')}</th>
              <th scope="col" className={t.end}>{say('مرتجعات دفعها', 'Returns paid')}</th>
              <th scope="col" className={t.end}>{say('في الخزينة', 'In the till')}</th>
              <th scope="col">{say('آخر عدّ', 'Last count')}</th>
              <th scope="col" className={t.end}>{say('له عند الأونلاين', 'Owed by Online')}</th>
              <th scope="col"><span className="visually-hidden">{say('الإجراءات', 'Actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.site.store_id} data-site-kind={row.site.kind} data-testid={`admin-site-row-${row.site.store_id}`}
                onClick={(event) => { if (pressedRow(event)) onAudit(row.site.store_id); }}>
                <th scope="row"><button type="button" className={s.title} data-till={row.site.store_id} onClick={() => onAudit(row.site.store_id)}><bdi>{storeDisplayName(row.site, lang === 'en')}</bdi></button></th>
                <td className={t.end}><Cents>{row.sales}</Cents></td>
                <td className={t.end}><Cents>{row.refunds}</Cents></td>
                <td className={t.end}><Cents>{row.till}</Cents></td>
                <td><CountState site={row.site} /></td>
                <td className={t.end}>
                  {row.site.kind === 'online' ? <span className={s.none}>—</span> : <Cents>{row.due}</Cents>}
                  {row.underReview > 0 ? <small className={s.under}>{isolateMoney(say(`منها ${formatMoney(row.underReview / 100)} قيد التحقق`, `${formatMoney(row.underReview / 100)} of it under verification`))}</small> : null}
                </td>
                <td className={t.edge}>
                  <span className={t.actions}>
                    <Button size="sm" variant="ghost" icon={Eye} data-testid={`audit-site-${row.site.store_id}`} onClick={() => onAudit(row.site.store_id)}>{say('تدقيق', 'Audit')}</Button>
                    {onWithdraw ? (
                      <Button size="sm" variant="outline" icon={ArrowDownToLine} data-testid={`withdraw-site-${row.site.store_id}`} disabled={!(row.till > 0)} onClick={() => onWithdraw(row.site.store_id)}>{say('سحب نقد', 'Withdraw')}</Button>
                    ) : null}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 ? (
            <tfoot>
              <tr>
                <th scope="row">{say('المجموع', 'Total')}</th>
                <td className={t.end}><Cents>{sumOf(rows, 'sales')}</Cents></td>
                <td className={t.end}><Cents>{sumOf(rows, 'refunds')}</Cents></td>
                <td className={t.end}><Cents>{sumOf(rows, 'till')}</Cents></td>
                <td />
                <td className={t.end}><Cents>{sumOf(rows, 'due')}</Cents></td>
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
