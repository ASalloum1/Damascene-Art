import { useCallback, useMemo, useState } from 'react';
import { ReceiptText } from 'lucide-react';
import { deriveSales } from './salesModel.js';
import { tr, formatDay, formatTime, formatMoney, formatMoneyCents, formatShortDay } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, PeriodControl, SiteFilter } from './ReportParts.jsx';
import { storeDisplayName } from '../storeDisplayName.mjs';
import { useTabKeys } from '../useTabKeys.js';
import { useReportLoad } from './useReportLoad.js';
import { useSalesScope } from './useSalesScope.js';
import parts from './parts.module.css';
import styles from './SalesReport.module.css';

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
            <div className={styles.down}>
              {day.deducted ? <span data-deducts="yes" style={{ blockSize: `${(day.deducted / bottom) * 100}%` }} /> : null}
              {day.owed ? <span data-deducts="no" style={{ blockSize: `${(day.owed / bottom) * 100}%` }} /> : null}
            </div>
            <small>{days.length > 16 ? Number(day.key.slice(8)) : formatShortDay(day.key, english)}</small>
          </div>
        ))}
      </div>
      <figcaption className={styles.legend}>
        <span><i data-kind="sale" />{t('قيمة البيع بعد المفاصلة', 'Sales after bargaining')}</span>
        {days.some(day => day.deducted) ? <span><i data-kind="refund" />{t('المبالغ المردودة يوم ردّها', 'Refunds on their refund day')}</span> : null}
        {days.some(day => day.owed) ? <span><i data-kind="refund" data-deducts="no" />{t('مدفوع عن مرتجعات أونلاين، لا يُخصم', 'Paid for online returns, not deducted')}</span> : null}
      </figcaption>
    </figure>
  );
}

function RowsTable({ rows, columns, label }) {
  return (
    <div className={parts.tableWrap} role="region" aria-label={label} tabIndex={0}>
      <table className={parts.table}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col" className={column.num ? parts.num : undefined}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.channel ?? row.kind}-${row.id}`}>
              {columns.map((column) => <td key={column.key} className={column.num ? parts.num : undefined}>{column.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Ledger({ model, kind, english, columns, empty, label }) {
  const t = tr(english);
  const days = model.days.filter((day) => day.rows.some((row) => row.kind === kind)).reverse();
  if (!days.length) return <EmptyBlock icon={ReceiptText} title={empty} />;
  return (
    <div className={styles.ledger}>
      {days.map((day) => (
        <section key={day.key} className={styles.day} aria-label={formatDay(day.key, english)}>
          <header>
            <h2>{formatDay(day.key, english)}</h2>
            <span>{kind === 'sale'
              ? t(`المبيعات: ${day.count}`, `${day.count} ${day.count === 1 ? 'sale' : 'sales'}`)
              : t(`المبالغ المردودة: ${day.refundCount}`, `${day.refundCount} ${day.refundCount === 1 ? 'refund' : 'refunds'}`)}</span>
            <strong>{formatMoneyCents(kind === 'sale' ? day.sales : day.refunds, english)}</strong>
          </header>
          <RowsTable rows={day.rows.filter((row) => row.kind === kind)} columns={columns} label={label} />
        </section>
      ))}
    </div>
  );
}

function Details({ model, role, english, section, onFilterChange }) {
  const t = tr(english);
  const tab = section === 'returns' ? 'refunds' : section === 'expenses' ? 'expenses' : 'sales';
  const setTab = (next) => onFilterChange({ section: next === 'refunds' ? 'returns' : next === 'sales' ? undefined : 'expenses' });
  const { listProps, tabProps } = useTabKeys({ active: tab, onSelect: setTab, panelId: () => 'report-sales-panel' });
  const money = (cents) => formatMoneyCents(cents, english);
  const tabs = [
    { id: 'sales', label: t(`المبيعات (${model.sales.length})`, `Sales (${model.sales.length})`) },
    { id: 'refunds', label: model.onlineInScope || model.inStore.refunds ? t(`المبالغ المردودة (${model.refunds.length})`, `Refunds (${model.refunds.length})`) : t(`مرتجعات أونلاين دفعها الفرع (${model.refunds.length})`, `Online returns the branch paid (${model.refunds.length})`) },
    { id: 'expenses', label: t('المصاريف ودفعات التجار', 'Expenses and vendors') },
  ];
  return (
    <section className={styles.details} aria-label={t('التفاصيل', 'Details')}>
      <div {...listProps} className={styles.tabs} aria-label={t('التفاصيل', 'Details')}>
        {tabs.map((item) => (
          <button key={item.id} {...tabProps(item.id)} id={`report-sales-tab-${item.id}`}>{item.label}</button>
        ))}
      </div>
      <div id="report-sales-panel" role="tabpanel" aria-labelledby={`report-sales-tab-${tab}`}>
        {tab === 'sales' ? (
          <Ledger model={model} kind="sale" english={english} label={tabs[0].label} empty={t('لا مبيعات في هذه الفترة.', 'No sales in this period.')} columns={[
            { key: 'at', label: t('الوقت', 'Time'), render: (row) => formatTime(row.at, english, model.timeZone) },
            { key: 'reference', label: t('المرجع', 'Reference'), render: (row) => <bdi dir="ltr">{row.reference ?? '—'}</bdi> },
            { key: 'channel', label: t('القناة', 'Channel'), render: (row) => (row.channel === 'online' ? t('أونلاين', 'Online') : t('حضوري', 'In store')) },
            ...(role === 'branch' ? [] : [{ key: 'store', label: t('المتجر', 'Store'), render: (row) => <bdi>{storeDisplayName(row.store, english) || '—'}</bdi> }]),
            { key: 'amount', label: t('قيمة البيع', 'Sale value'), num: true, render: (row) => money(row.cents) },
          ]} />
        ) : null}
        {tab === 'refunds' ? (
          <Ledger model={model} kind="refund" english={english} label={tabs[1].label} empty={t('لا مبالغ مردودة في هذه الفترة.', 'No refunds in this period.')} columns={[
            { key: 'at', label: t('تاريخ الردّ', 'Refunded'), render: (row) => formatTime(row.at, english, model.timeZone) },
            { key: 'reference', label: t('المرجع', 'Reference'), render: (row) => <bdi dir="ltr">{row.reference ?? '—'}</bdi> },
            { key: 'channel', label: t('القناة', 'Channel'), render: (row) => row.channel === 'in_store' ? t('حضوري', 'In store') : t('أونلاين', 'Online') },
            { key: 'store', label: t('متجر ردّ المبلغ', 'Paid at'), render: (row) => <bdi>{storeDisplayName(row.store, english) || '—'}</bdi> },
            { key: 'by', label: t('سجّله', 'Recorded by'), render: (row) => <bdi>{row.recorded_by ?? '—'}</bdi> },
            { key: 'amount', label: t('المبلغ', 'Amount'), num: true, render: (row) => money(row.cents) },
          ]} />
        ) : null}
        {tab === 'expenses' ? (
          <div className={styles.spending}>
            <dl className={styles.totals}>
              <div><dt>{t('إجمالي المصاريف', 'Total expenses')}</dt><dd>{formatMoney(model.expenses.expense_total, english)}</dd></div>
              <div><dt>{t('إجمالي دفعات التجّار', 'Total vendor payments')}</dt><dd>{formatMoney(model.expenses.vendor_payment_total, english)}</dd></div>
            </dl>
            <a href={`${import.meta.env.BASE_URL}expenses-vendors`}>{t('المصاريف والدفعات', 'Expenses & Payments')}</a>
          </div>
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
  const storeShare = model.salesCents ? 100 - onlineShare : 0;
  const best = model.days.reduce((winner, day) => (day.sales > (winner?.sales ?? -1) ? day : winner), null);
  const average = model.saleCount ? Math.round(model.salesCents / model.saleCount) : null;
  const refundRatio = model.onlineInScope && model.online.sales ? Math.round((model.online.refunds / model.online.sales) * 1000) / 10 : null;
  const maxSite = Math.max(1, ...model.sites.map((site) => site.sales));
  return (
    <div className={styles.analytics}>
      <section className={styles.panel} aria-labelledby="report-mix">
        <h2 id="report-mix">{t('توزيع البيع بين القناتين', 'Sales by channel')}</h2>
        <div className={styles.mix} role="img" aria-label={t(`الأونلاين ${onlineShare}%، الحضوري ${storeShare}%`, `Online ${onlineShare}%, in store ${storeShare}%`)}>
          <span data-channel="online" style={{ flexGrow: onlineShare }} />
          <span data-channel="in_store" style={{ flexGrow: storeShare }} />
        </div>
        <dl className={styles.mixLegend}>
          <div><dt><i data-channel="online" />{t('الأونلاين', 'Online')}</dt><dd>{money(model.online.sales ?? 0)} · {onlineShare}%</dd></div>
          <div><dt><i data-channel="in_store" />{t('الحضوري', 'In store')}</dt><dd>{money(model.inStore.sales ?? 0)} · {storeShare}%</dd></div>
        </dl>
      </section>
      <section className={styles.panel} aria-labelledby="report-facts">
        <h2 id="report-facts">{t('مؤشرات الفترة', 'Period indicators')}</h2>
        <dl className={styles.facts}>
          <div><dt>{t('عدد المبيعات', 'Number of sales')}</dt><dd>{model.saleCount}</dd></div>
          <div><dt>{t('متوسط قيمة البيع', 'Average sale')}</dt><dd>{money(average)}</dd></div>
          <div><dt>{t('نسبة المردود من مبيعات الأونلاين', 'Online refunds ÷ online sales')}</dt><dd>{refundRatio === null ? '—' : `${refundRatio}%`}</dd></div>
          <div><dt>{t('أعلى يوم بيع', 'Best sales day')}</dt><dd>{best?.sales ? `${formatShortDay(best.key, english)} · ${money(best.sales)}` : '—'}</dd></div>
        </dl>
      </section>
      <section className={`${styles.panel} ${styles.wide}`} aria-labelledby="report-sites">
        <h2 id="report-sites">{t('ترتيب المتاجر حسب قيمة البيع', 'Stores ranked by sale value')}</h2>
        {model.sites.length ? (
          <ol className={styles.ranking}>
            {model.sites.map((site) => (
              <li key={site.id}>
                <span><bdi>{storeDisplayName(site, english) || t('المتجر الإلكتروني', 'Online Store')}</bdi></span>
                <span className={styles.rankBar}><span style={{ inlineSize: `${(site.sales / maxSite) * 100}%` }} /></span>
                <strong>{money(site.sales)}</strong>
              </li>
            ))}
          </ol>
        ) : <p className={styles.muted}>{t('لا مبيعات في هذه الفترة.', 'No sales in this period.')}</p>}
      </section>
      <section className={`${styles.panel} ${styles.wide}`} aria-labelledby="report-products">
        <h2 id="report-products">{t('أكثر المنتجات مبيعاً', 'Best-selling products')}</h2>
        {model.topProducts?.length ? (
          <ol className={styles.ranking}>
            {model.topProducts.map((product) => (
              <li key={product.id}>
                <span><bdi>{(english && product.english_name) || product.name}</bdi></span>
                <span className={styles.rankBar}><span style={{ inlineSize: `${100 * product.sold_count / model.topProducts[0].sold_count}%` }} /></span>
                <strong>{t('الكمية المباعة', 'Units sold')} · {product.sold_count}</strong>
              </li>
            ))}
          </ol>
        ) : <p className={styles.muted}>{t('لا منتجات مباعة في هذه الفترة.', 'No products sold in this period.')}</p>}
      </section>
    </div>
  );
}

export default function SalesReport({ role, english, api, filters, onFilterChange, section }) {
  const t = tr(english);
  const view = filters.view === 'analytics' ? 'analytics' : 'report';
  const { from, to, storeId, stores, setPeriod, setStore, revision, refresh } = useSalesScope({ role, api, filters, onFilterChange });
  // Keep the site calendar available across reloads without retaining stale totals.
  const [today, setToday] = useState();
  const fetchReport = useCallback(async (signal) => {
    const report = await api.report({ from, to, storeId, signal });
    if (!signal.aborted) setToday(report.period.today);
    return report;
  }, [api, from, to, storeId]);
  const load = useReportLoad(fetchReport, `${role}:${from}:${to}:${storeId}:${revision}`, 'SalesReport');
  const period = load.data?.period;
  const model = useMemo(() => (load.data ? deriveSales(load.data) : null), [load.data]);
  const money = (cents) => formatMoneyCents(cents, english);
  const empty = model && !model.sales.length && !model.refunds.length;
  const scope = role === 'branch'
    ? t('مبيعات فرعك الحضورية', 'Your branch\'s in-store sales')
    : role === 'online' ? t('مبيعات المتجر الإلكتروني فقط', 'Online store sales only') : t('كل المتاجر، أو متجر واحد من الفلتر', 'Every store, or one store from the filter');

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="report-sales-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h1 id="report-sales-title">{t('لوحة المبيعات', 'Sales overview')}</h1>
          <p>{scope}</p>
        </div>
        <div className={parts.toolbar}>
          {role === 'admin' ? (
            <div className={parts.segmented} role="group" aria-label={t('العرض', 'View')}>
              <button type="button" className={parts.segment} aria-pressed={view === 'report'} onClick={() => onFilterChange({ view: undefined })}>{t('التقرير', 'Report')}</button>
              <button type="button" className={parts.segment} aria-pressed={view === 'analytics'} onClick={() => onFilterChange({ view: 'analytics' })}>{t('التحليلات', 'Analytics')}</button>
            </div>
          ) : null}
        </div>
      </div>
      <div className={parts.toolbar}>
        <PeriodControl from={period?.from || from || ''} to={period?.to || to || ''} today={today} onChange={setPeriod} english={english} idPrefix="report-sales" />
        {role === 'admin' && stores.data ? <SiteFilter stores={stores.data} storeId={storeId} onChange={setStore} english={english} /> : null}
      </div>
      {stores.status === 'error' ? <ErrorBlock compact error={stores.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !model ? <LoadingBlock english={english} /> : null}
      {model ? (
        <div className={styles.body} aria-busy={load.status === 'loading'}>
          <section className={styles.overview} aria-label={t('ملخص الفترة', 'Period summary')}>
            <dl className={styles.totals}>
              <div className={styles.net}><dt>{t('صافي المبيعات', 'Net sales')}</dt><dd>{money(model.netCents)}</dd></div>
              <div><dt>{model.onlineInScope ? t('قيمة البيع بعد المفاصلة', 'Sales after bargaining') : t('المبيعات الحضورية بعد المفاصلة', 'In-store sales after bargaining')}</dt><dd>{money(model.salesCents)}</dd></div>
              {!model.onlineInScope && model.inStore.refunds > 0 ? <div><dt>{t('ردّ بيع الفرع', 'In-store sale refunds')}</dt><dd className={styles.minus}>{money(-model.inStore.refunds)}</dd></div> : null}
              {model.onlineInScope
                ? <div><dt>{t('المبالغ المردودة بتاريخ ردّها', 'Refunds, by refund date')}</dt><dd className={styles.minus}>{money(-model.refundCents)}</dd></div>
                : <div><dt>{t('دفعه الفرع عن مرتجعات أونلاين', 'Branch paid for online returns')}</dt><dd className={styles.owed}>{money(model.online.refunds)}</dd><dd className={styles.owedNote}>{t('مستحق على الأونلاين، لا يُخصم', 'Owed back by online, not deducted')}</dd></div>}
            </dl>
            {empty ? <EmptyBlock icon={ReceiptText} title={t('لا مبيعات ولا مبالغ مردودة في هذه الفترة', 'No sales or refunds in this period')}>{t('اختر فترة أطول من أزرار الفترة.', 'Pick a longer period with the period buttons.')}</EmptyBlock> : <DailyChart model={model} english={english} />}
          </section>
          {role === 'admin' && view === 'analytics' ? <Analytics model={model} english={english} /> : <Details model={model} role={role} section={section} onFilterChange={onFilterChange} english={english} />}
        </div>
      ) : null}
    </section>
  );
}
