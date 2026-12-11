// PROTOTYPE ONLY (#265). «المبيعات», variant B: «كشف الفترة».
// One equation states the period (sale value after bargaining − refunds dated by their
// refund day = net), then a day-by-day ledger of every sale and refund. The admin's
// analytics in this variant is a per-site comparison under the equation.
import { useMemo } from 'react';
import { ArrowLeftRight, ReceiptText, Store } from 'lucide-react';
import { deriveSales, emptyReportFor } from './salesModel.js';
import { formatDay, formatMoneyCents, formatTime, toCents } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, PeriodControl, RefreshButton, SiteFilter, tr } from './ReportParts.jsx';
import { useReportLoad } from './useReportLoad.js';
import { useSalesScope } from './useSalesScope.js';
import parts from './parts.module.css';
import styles from './SalesB.module.css';

function Equation({ model, role, english, onOpenReceivables }) {
  const t = tr(english);
  const money = (cents) => formatMoneyCents(cents, english);
  if (!model.refundsDeduct) {
    return (
      <div className={styles.equationWrap}>
        <dl className={styles.equation}>
          <div><dt>{t('المبيعات الحضورية بعد المفاصلة', 'In-store sales after bargaining')}</dt><dd>{money(model.inStore.sales)}</dd></div>
          <div className={styles.operator} aria-hidden="true">=</div>
          <div className={styles.result}><dt>{t('صافي المبيعات', 'Net sales')}</dt><dd>{money(model.netCents)}</dd></div>
        </dl>
        {model.refundCents > 0 ? (
          <aside className={styles.owedNote}>
            <ArrowLeftRight size={18} aria-hidden="true" />
            <p>
              {role === 'admin'
                ? t(`دفع هذا الفرع ${money(model.refundCents)} عن مرتجعات أونلاين في الفترة. لا تُخصم من مبيعاته، وتُسجل مستحقاً له على الأونلاين.`, `This branch paid ${money(model.refundCents)} for online returns in the period. It is not deducted from its sales: the online store owes it back.`)
                : t(`دفعتَ ${money(model.refundCents)} عن مرتجعات أونلاين في الفترة. لا تُخصم من مبيعاتك، وتُسجل مستحقاً لك على الأونلاين.`, `You paid ${money(model.refundCents)} for online returns in the period. It is not deducted from your sales: the online store owes it back to you.`)}
            </p>
            {onOpenReceivables ? <button type="button" onClick={onOpenReceivables}>{t('المستحقّات', 'Receivables')}</button> : null}
          </aside>
        ) : null}
      </div>
    );
  }
  return (
    <div className={styles.equationWrap}>
      <dl className={styles.equation}>
        <div><dt>{t('قيمة البيع بعد المفاصلة', 'Sales after bargaining')}</dt><dd>{money(model.salesCents)}</dd></div>
        <div className={styles.operator} aria-hidden="true">−</div>
        <div><dt>{t('المبالغ المردودة بتاريخ ردّها', 'Refunds, by refund date')}</dt><dd className={styles.minus}>{money(model.refundCents)}</dd></div>
        <div className={styles.operator} aria-hidden="true">=</div>
        <div className={styles.result}><dt>{t('صافي المبيعات', 'Net sales')}</dt><dd>{money(model.netCents)}</dd></div>
      </dl>
      {model.onlineInScope && model.inStoreInScope ? (
        <p className={styles.channelLine}>
          {t('الأونلاين', 'Online')} {money(model.online.sales)} − {money(model.online.refunds)} = <strong>{money(model.online.net)}</strong>
          <span aria-hidden="true"> · </span>
          {t('الحضوري', 'In store')} <strong>{money(model.inStore.net)}</strong>
        </p>
      ) : null}
    </div>
  );
}

function SiteComparison({ model, english }) {
  const t = tr(english);
  const max = Math.max(1, ...model.sites.map((site) => site.sales));
  if (!model.sites.length) return null;
  return (
    <section className={styles.block} aria-labelledby="p265-sales-b-sites">
      <div className={styles.blockHead}>
        <h3 id="p265-sales-b-sites">{t('حسب الموقع', 'By site')}</h3>
        <p>{t('تحليلات الأدمن في هذه النسخة: مقارنة المواقع في الفترة نفسها.', 'The admin analytics in this variant: the sites compared over the same period.')}</p>
      </div>
      <div className={parts.tableWrap}>
        <table className={parts.table}>
          <thead><tr>
            <th scope="col">{t('الموقع', 'Site')}</th>
            <th scope="col" className={parts.num}>{t('عدد المبيعات', 'Sales')}</th>
            <th scope="col" className={parts.num}>{t('قيمة البيع', 'Sale value')}</th>
            <th scope="col">{t('الحصة', 'Share')}</th>
            <th scope="col" className={parts.num}>{t('دفعه عن مرتجعات أونلاين', 'Paid for online returns')}</th>
          </tr></thead>
          <tbody>
            {model.sites.map((site) => (
              <tr key={site.id}>
                <th scope="row">{site.name ?? (site.channel === 'online' ? t('المتجر الإلكتروني', 'Online store') : '—')}</th>
                <td className={parts.num}>{site.count}</td>
                <td className={parts.num}>{formatMoneyCents(site.sales, english)}</td>
                <td><span className={styles.share}><span style={{ inlineSize: `${Math.round((site.sales / max) * 100)}%` }} /></span></td>
                <td className={parts.num}>{site.refundsPaid ? formatMoneyCents(site.refundsPaid, english) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Ledger({ model, english }) {
  const t = tr(english);
  const days = model.days.filter((day) => day.rows.length).reverse();
  if (!days.length) {
    return <EmptyBlock icon={ReceiptText} title={t('لا مبيعات ولا مبالغ مردودة في هذه الفترة', 'No sales or refunds in this period')}>{t('اختر فترة أطول، أو عد بعد أول بيع.', 'Pick a longer period, or come back after the first sale.')}</EmptyBlock>;
  }
  return (
    <div className={styles.ledger}>
      {days.map((day) => (
        <section key={day.key} className={styles.day} aria-label={formatDay(day.key, english)}>
          <header>
            <h4>{formatDay(day.key, english)}</h4>
            <span>{t(`المبيعات: ${day.count}`, `${day.count} ${day.count === 1 ? 'sale' : 'sales'}`)}</span>
            <strong>{formatMoneyCents(day.net, english)}</strong>
          </header>
          <ul>
            {day.rows.map((row) => (
              <li key={`${row.kind}-${row.id}`} data-kind={row.kind} data-deducts={row.kind === 'refund' && model.refundsDeduct ? 'yes' : 'no'}>
                <time dateTime={row.at}>{formatTime(row.at, english)}</time>
                <span className={styles.what}>
                  <bdi>{row.reference ?? '—'}</bdi>
                  <small>
                    {row.kind === 'sale'
                      ? (row.channel === 'online' ? t('أونلاين', 'Online') : t('حضوري', 'In store'))
                      : (model.refundsDeduct ? t('مبلغ مردود', 'Refund') : t('مردود أونلاين، مستحق على الأونلاين', 'Online refund, owed back by online'))}
                    {row.store?.name ? ` · ${row.store.name}` : ''}
                  </small>
                </span>
                <span className={styles.amount}>{formatMoneyCents(row.kind === 'refund' ? -row.cents : row.cents, english, { signed: true })}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function SalesB({ role, english, api, filters, onFilterChange, onOpenReceivables }) {
  const t = tr(english);
  const { from, to, storeId, stores, setPeriod, setStore, revision, refresh } = useSalesScope({ role, api, filters, onFilterChange, defaultPreset: 'today' });
  const load = useReportLoad((signal) => api.report({ from, to, storeId, signal }), `${from}:${to}:${storeId}:${revision}`, emptyReportFor(role), 'Prototype265.SalesB');
  const model = useMemo(() => (load.data ? deriveSales(load.data, from, to) : null), [load.data, from, to]);
  const scope = role === 'branch'
    ? t('مبيعات فرعك الحضورية', 'Your branch\'s in-store sales')
    : role === 'online' ? t('مبيعات المتجر الإلكتروني فقط', 'Online store sales only') : t('كل المواقع، أو موقع واحد من الفلتر', 'Every site, or one site from the filter');

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="p265-sales-b-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h2 id="p265-sales-b-title">{t('كشف المبيعات', 'Sales statement')}</h2>
          <p><Store size={14} aria-hidden="true" /> {scope}</p>
        </div>
        <RefreshButton onClick={refresh} english={english} busy={load.status === 'loading'} />
      </div>
      <div className={parts.toolbar}>
        <PeriodControl from={from} to={to} onChange={setPeriod} english={english} idPrefix="p265-sales-b" />
        {role === 'admin' ? <SiteFilter stores={stores} storeId={storeId} onChange={setStore} english={english} /> : null}
      </div>
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !model ? <LoadingBlock english={english} /> : null}
      {model ? (
        <div className={styles.body} aria-busy={load.status === 'loading'}>
          <Equation model={model} role={role} english={english} onOpenReceivables={onOpenReceivables} />
          {role === 'admin' && !storeId ? <SiteComparison model={model} english={english} /> : null}
          <section className={styles.block} aria-labelledby="p265-sales-b-ledger">
            <div className={styles.blockHead}>
              <h3 id="p265-sales-b-ledger">{t('يوماً بيوم', 'Day by day')}</h3>
              <p>{t('كل بيع بقيمته بعد المفاصلة، وكل مبلغ مردود في يوم ردّه.', 'Every sale at its value after bargaining, every refund on the day it was paid.')}</p>
            </div>
            <Ledger model={model} english={english} />
          </section>
          <details className={styles.expenses}>
            <summary>
              {t('المصاريف ودفعات التجار', 'Expenses and vendor payments')}
              <span>{formatMoneyCents((toCents(model.expenses.expense_total) ?? 0) + (toCents(model.expenses.vendor_payment_total) ?? 0), english)}</span>
            </summary>
            {model.expenses.items?.length ? (
              <ul>
                {model.expenses.items.map((item) => (
                  <li key={`${item.kind}-${item.id}`}>
                    <span>{item.kind === 'expense' ? t('مصروف', 'Expense') : t('دفعة تاجر', 'Vendor payment')} · {item.description ?? '—'}{item.store?.name ? ` · ${item.store.name}` : ''}</span>
                    <strong>{formatMoneyCents(toCents(item.amount), english)}</strong>
                  </li>
                ))}
              </ul>
            ) : <p>{t('لا مصاريف ولا دفعات تجار في هذه الفترة.', 'No expenses or vendor payments in this period.')}</p>}
          </details>
        </div>
      ) : null}
    </section>
  );
}
