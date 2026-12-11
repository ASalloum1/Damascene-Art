// PROTOTYPE ONLY (#265). «المبيعات», variant C: «لوحة الفترة».
// A daily chart leads (sales above the line, refunds below it), the three totals sit in
// the chart's own header, and the rows live in tabs underneath. The admin gets a second
// view, «التحليلات», built only from the same period's rows.
import { useMemo, useState } from 'react';
import { ReceiptText } from 'lucide-react';
import { deriveSales, emptyReportFor } from './salesModel.js';
import { formatDateTime, formatMoneyCents, formatShortDay, toCents } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, PeriodControl, RefreshButton, SiteFilter, tr } from './ReportParts.jsx';
import { useReportLoad } from './useReportLoad.js';
import { useSalesScope } from './useSalesScope.js';
import parts from './parts.module.css';
import styles from './SalesC.module.css';

function DailyChart({ model, english }) {
  const t = tr(english);
  const days = model.days;
  const top = Math.max(1, ...days.map((day) => day.sales));
  const bottom = Math.max(0, ...days.map((day) => day.refunds));
  const scale = top + bottom;
  const upShare = top / scale;
  const label = t(
    `المبيعات اليومية من ${formatShortDay(days[0]?.key, english)} إلى ${formatShortDay(days.at(-1)?.key, english)}`,
    `Daily sales from ${formatShortDay(days[0]?.key, english)} to ${formatShortDay(days.at(-1)?.key, english)}`,
  );
  return (
    <figure className={styles.chart} aria-label={label}>
      <div className={styles.plot} style={{ '--days': days.length, '--up': upShare }}>
        {days.map((day) => (
          <div key={day.key} className={styles.column} title={`${formatShortDay(day.key, english)}: ${formatMoneyCents(day.sales, english)}${day.refunds ? ` / ${formatMoneyCents(-day.refunds, english)}` : ''}`}>
            <div className={styles.up}><span style={{ blockSize: `${(day.sales / top) * 100}%` }} /></div>
            <div className={styles.down}>{bottom ? <span data-deducts={model.refundsDeduct ? 'yes' : 'no'} style={{ blockSize: `${(day.refunds / bottom) * 100}%` }} /> : null}</div>
            <small>{days.length > 16 ? Number(day.key.slice(8)) : formatShortDay(day.key, english)}</small>
          </div>
        ))}
      </div>
      <figcaption className={styles.legend}>
        <span><i data-kind="sale" />{t('قيمة البيع بعد المفاصلة', 'Sales after bargaining')}</span>
        {bottom ? <span><i data-kind="refund" data-deducts={model.refundsDeduct ? 'yes' : 'no'} />{model.refundsDeduct ? t('المبالغ المردودة يوم ردّها', 'Refunds on their refund day') : t('مدفوع عن مرتجعات أونلاين، لا يُخصم', 'Paid for online returns, not deducted')}</span> : null}
      </figcaption>
    </figure>
  );
}

function RowsTable({ rows, columns, empty, label }) {
  if (!rows.length) return <EmptyBlock icon={ReceiptText} title={empty} />;
  return (
    <div className={parts.tableWrap} role="region" aria-label={label} tabIndex={0}>
      <table className={parts.table}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col" className={column.num ? parts.num : undefined}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.kind ?? 'row'}-${row.id}`}>
              {columns.map((column) => <td key={column.key} className={column.num ? parts.num : undefined}>{column.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Details({ model, role, english }) {
  const t = tr(english);
  const [tab, setTab] = useState('sales');
  const money = (cents) => formatMoneyCents(cents, english);
  const tabs = [
    { id: 'sales', label: t(`المبيعات (${model.sales.length})`, `Sales (${model.sales.length})`) },
    { id: 'refunds', label: model.refundsDeduct ? t(`المبالغ المردودة (${model.refunds.length})`, `Refunds (${model.refunds.length})`) : t(`مرتجعات أونلاين دفعها الفرع (${model.refunds.length})`, `Online returns the branch paid (${model.refunds.length})`) },
    { id: 'expenses', label: t('المصاريف ودفعات التجار', 'Expenses and vendors') },
  ];
  const expenses = (model.expenses.items ?? []).map((item) => ({ ...item, kind: item.kind ?? 'expense' }));
  return (
    <section className={styles.details} aria-label={t('التفاصيل', 'Details')}>
      <div className={styles.tabs} role="tablist" aria-label={t('التفاصيل', 'Details')}>
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" id={`p265-sales-c-tab-${item.id}`} aria-controls="p265-sales-c-panel" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>
      <div id="p265-sales-c-panel" role="tabpanel" aria-labelledby={`p265-sales-c-tab-${tab}`}>
        {tab === 'sales' ? (
          <RowsTable rows={[...model.sales].reverse()} label={tabs[0].label} empty={t('لا مبيعات في هذه الفترة.', 'No sales in this period.')} columns={[
            { key: 'at', label: t('الوقت', 'Time'), render: (row) => formatDateTime(row.at, english) },
            { key: 'reference', label: t('المرجع', 'Reference'), render: (row) => <bdi>{row.reference}</bdi> },
            { key: 'channel', label: t('القناة', 'Channel'), render: (row) => (row.channel === 'online' ? t('أونلاين', 'Online') : t('حضوري', 'In store')) },
            ...(role === 'branch' ? [] : [{ key: 'store', label: t('الموقع', 'Site'), render: (row) => row.store?.name ?? '—' }]),
            { key: 'amount', label: t('قيمة البيع', 'Sale value'), num: true, render: (row) => money(row.cents) },
          ]} />
        ) : null}
        {tab === 'refunds' ? (
          <RowsTable rows={[...model.refunds].reverse()} label={tabs[1].label} empty={t('لا مبالغ مردودة في هذه الفترة.', 'No refunds in this period.')} columns={[
            { key: 'at', label: t('تاريخ الردّ', 'Refunded'), render: (row) => formatDateTime(row.at, english) },
            { key: 'reference', label: t('رقم الطلب', 'Order'), render: (row) => <bdi>{row.reference ?? '—'}</bdi> },
            { key: 'store', label: t('موقع ردّ المبلغ', 'Paid at'), render: (row) => row.store?.name ?? '—' },
            { key: 'by', label: t('سجّله', 'Recorded by'), render: (row) => row.recorded_by ?? '—' },
            { key: 'amount', label: t('المبلغ', 'Amount'), num: true, render: (row) => money(row.cents) },
          ]} />
        ) : null}
        {tab === 'expenses' ? (
          <RowsTable rows={expenses} label={tabs[2].label} empty={t('لا مصاريف ولا دفعات تجار في هذه الفترة.', 'No expenses or vendor payments in this period.')} columns={[
            { key: 'at', label: t('تاريخ الدفع', 'Paid'), render: (row) => formatDateTime(row.paid_at, english) },
            { key: 'kind', label: t('النوع', 'Type'), render: (row) => (row.kind === 'expense' ? t('مصروف', 'Expense') : t('دفعة تاجر', 'Vendor payment')) },
            { key: 'description', label: t('التفاصيل', 'Details'), render: (row) => row.description ?? '—' },
            { key: 'amount', label: t('المبلغ', 'Amount'), num: true, render: (row) => money(toCents(row.amount)) },
          ]} />
        ) : null}
      </div>
    </section>
  );
}

function Analytics({ model, english }) {
  const t = tr(english);
  const money = (cents) => formatMoneyCents(cents, english);
  const total = Math.max(1, model.salesCents);
  const onlineShare = model.onlineInScope ? Math.round(((model.online.sales ?? 0) / total) * 100) : 0;
  const best = model.days.reduce((winner, day) => (day.sales > (winner?.sales ?? -1) ? day : winner), null);
  const average = model.saleCount ? Math.round(model.salesCents / model.saleCount) : null;
  const refundRatio = model.onlineInScope && model.online.sales ? Math.round((model.online.refunds / model.online.sales) * 1000) / 10 : null;
  const maxSite = Math.max(1, ...model.sites.map((site) => site.sales));
  return (
    <div className={styles.analytics}>
      <section className={styles.panel} aria-labelledby="p265-c-mix">
        <h3 id="p265-c-mix">{t('توزيع البيع بين القناتين', 'Sales by channel')}</h3>
        <div className={styles.mix} role="img" aria-label={t(`الأونلاين ${onlineShare}%، الحضوري ${100 - onlineShare}%`, `Online ${onlineShare}%, in store ${100 - onlineShare}%`)}>
          <span data-channel="online" style={{ flexGrow: onlineShare || 0.0001 }} />
          <span data-channel="in_store" style={{ flexGrow: (100 - onlineShare) || 0.0001 }} />
        </div>
        <dl className={styles.mixLegend}>
          <div><dt><i data-channel="online" />{t('الأونلاين', 'Online')}</dt><dd>{money(model.online.sales ?? 0)} · {onlineShare}%</dd></div>
          <div><dt><i data-channel="in_store" />{t('الحضوري', 'In store')}</dt><dd>{money(model.inStore.sales ?? 0)} · {100 - onlineShare}%</dd></div>
        </dl>
      </section>
      <section className={styles.panel} aria-labelledby="p265-c-facts">
        <h3 id="p265-c-facts">{t('مؤشرات الفترة', 'Period indicators')}</h3>
        <dl className={styles.facts}>
          <div><dt>{t('عدد المبيعات', 'Number of sales')}</dt><dd>{model.saleCount}</dd></div>
          <div><dt>{t('متوسط قيمة البيع', 'Average sale')}</dt><dd>{money(average)}</dd></div>
          <div><dt>{t('نسبة المردود من مبيعات الأونلاين', 'Online refunds ÷ online sales')}</dt><dd>{refundRatio === null ? '—' : `${refundRatio}%`}</dd></div>
          <div><dt>{t('أعلى يوم بيع', 'Best sales day')}</dt><dd>{best?.sales ? `${formatShortDay(best.key, english)} · ${money(best.sales)}` : '—'}</dd></div>
        </dl>
      </section>
      <section className={`${styles.panel} ${styles.wide}`} aria-labelledby="p265-c-sites">
        <h3 id="p265-c-sites">{t('ترتيب المواقع حسب قيمة البيع', 'Sites ranked by sale value')}</h3>
        {model.sites.length ? (
          <ol className={styles.ranking}>
            {model.sites.map((site) => (
              <li key={site.id}>
                <span>{site.name ?? t('المتجر الإلكتروني', 'Online store')}</span>
                <span className={styles.rankBar}><span style={{ inlineSize: `${(site.sales / maxSite) * 100}%` }} /></span>
                <strong>{money(site.sales)}</strong>
              </li>
            ))}
          </ol>
        ) : <p className={styles.muted}>{t('لا مبيعات في هذه الفترة.', 'No sales in this period.')}</p>}
      </section>
    </div>
  );
}

export default function SalesC({ role, english, api, filters, onFilterChange }) {
  const t = tr(english);
  const [view, setView] = useState('report');
  const { from, to, storeId, stores, setPeriod, setStore, revision, refresh } = useSalesScope({ role, api, filters, onFilterChange, defaultPreset: 'week' });
  const load = useReportLoad((signal) => api.report({ from, to, storeId, signal }), `${from}:${to}:${storeId}:${revision}`, emptyReportFor(role), 'Prototype265.SalesC');
  const model = useMemo(() => (load.data ? deriveSales(load.data, from, to) : null), [load.data, from, to]);
  const money = (cents) => formatMoneyCents(cents, english);
  const empty = model && !model.sales.length && !model.refunds.length;
  const scope = role === 'branch'
    ? t('مبيعات فرعك الحضورية', 'Your branch\'s in-store sales')
    : role === 'online' ? t('مبيعات المتجر الإلكتروني فقط', 'Online store sales only') : t('كل المواقع، أو موقع واحد من الفلتر', 'Every site, or one site from the filter');

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="p265-sales-c-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h2 id="p265-sales-c-title">{t('لوحة المبيعات', 'Sales overview')}</h2>
          <p>{scope}</p>
        </div>
        <div className={parts.toolbar}>
          {role === 'admin' ? (
            <div className={parts.segmented} role="group" aria-label={t('العرض', 'View')}>
              <button type="button" className={parts.segment} aria-pressed={view === 'report'} onClick={() => setView('report')}>{t('التقرير', 'Report')}</button>
              <button type="button" className={parts.segment} aria-pressed={view === 'analytics'} onClick={() => setView('analytics')}>{t('التحليلات', 'Analytics')}</button>
            </div>
          ) : null}
          <RefreshButton onClick={refresh} english={english} busy={load.status === 'loading'} />
        </div>
      </div>
      <div className={parts.toolbar}>
        <PeriodControl from={from} to={to} onChange={setPeriod} english={english} idPrefix="p265-sales-c" />
        {role === 'admin' ? <SiteFilter stores={stores} storeId={storeId} onChange={setStore} english={english} /> : null}
      </div>
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !model ? <LoadingBlock english={english} /> : null}
      {model ? (
        <div className={styles.body} aria-busy={load.status === 'loading'}>
          <section className={styles.overview} aria-label={t('ملخص الفترة', 'Period summary')}>
            <dl className={styles.totals}>
              <div className={styles.net}><dt>{t('صافي المبيعات', 'Net sales')}</dt><dd>{money(model.netCents)}</dd></div>
              <div><dt>{model.refundsDeduct ? t('قيمة البيع بعد المفاصلة', 'Sales after bargaining') : t('المبيعات الحضورية بعد المفاصلة', 'In-store sales after bargaining')}</dt><dd>{money(model.salesCents)}</dd></div>
              {model.refundsDeduct
                ? <div><dt>{t('المبالغ المردودة بتاريخ ردّها', 'Refunds, by refund date')}</dt><dd className={styles.minus}>{money(-model.refundCents)}</dd></div>
                : <div><dt>{t('دفعه الفرع عن مرتجعات أونلاين', 'Branch paid for online returns')}</dt><dd className={styles.owed}>{money(model.refundCents)}</dd><small>{t('مستحق على الأونلاين، لا يُخصم', 'Owed back by online, not deducted')}</small></div>}
            </dl>
            {empty ? <EmptyBlock icon={ReceiptText} title={t('لا مبيعات ولا مبالغ مردودة في هذه الفترة', 'No sales or refunds in this period')}>{t('اختر فترة أطول من أزرار الفترة.', 'Pick a longer period with the period buttons.')}</EmptyBlock> : <DailyChart model={model} english={english} />}
          </section>
          {role === 'admin' && view === 'analytics' ? <Analytics model={model} english={english} /> : <Details model={model} role={role} english={english} />}
        </div>
      ) : null}
    </section>
  );
}
