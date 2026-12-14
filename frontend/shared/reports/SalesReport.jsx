import { useCallback, useMemo } from 'react';
import { ReceiptText } from 'lucide-react';
import { deriveSales } from './salesModel.js';
import { tr, formatDay, formatTime, formatMoney, formatMoneyCents, formatShortDay } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, PeriodControl, SiteFilter } from './ReportParts.jsx';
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
      <div className={styles.plot} role="region" aria-label={label} tabIndex={0} style={{ '--days': days.length, '--up': upShare }}>
        {days.map((day) => (
          <div key={day.key} className={styles.column} title={`${formatShortDay(day.key, english, 'UTC')}: ${formatMoneyCents(day.sales, english)}${day.refunds ? ` / ${formatMoneyCents(-day.refunds, english)}` : ''}`}>
            <span className={parts.srOnly}>{formatDay(day.key, english, 'UTC')} · {t('المبيعات', 'Sales')} {formatMoneyCents(day.sales, english)} · {t('المردود', 'Refunds')} {formatMoneyCents(day.refunds, english)}</span>
            <div className={styles.up}><span style={{ blockSize: `${(day.sales / top) * 100}%` }} /></div>
            <div className={styles.down}>{bottom ? <span data-deducts={model.refundsDeduct ? 'yes' : 'no'} style={{ blockSize: `${(day.refunds / bottom) * 100}%` }} /> : null}</div>
            <small>{days.length > 16 ? Number(day.key.slice(8)) : formatShortDay(day.key, english, 'UTC')}</small>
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

function Details({ model, role, english, section, onFilterChange }) {
  const t = tr(english);
  const tab = section === 'returns' ? 'refunds' : section === 'expenses' ? 'expenses' : 'sales';
  const refunds = tab === 'refunds';
  const tabs = [
    { id: 'sales', label: t(`المبيعات (${model.sales.length})`, `Sales (${model.sales.length})`) },
    { id: 'refunds', label: model.refundsDeduct ? t(`المبالغ المردودة (${model.refunds.length})`, `Refunds (${model.refunds.length})`) : t(`مرتجعات أونلاين دفعها الفرع (${model.refunds.length})`, `Online returns the branch paid (${model.refunds.length})`) },
    { id: 'expenses', label: t('المصاريف ودفعات التجار', 'Expenses and vendor payments') },
  ];
  const days = model.days.filter((day) => day.rows.some((row) => row.kind === (refunds ? 'refund' : 'sale'))).reverse();
  return (
    <section className={styles.details} aria-label={t('التفاصيل', 'Details')}>
      <div className={styles.tabs} role="group" aria-label={t('نوع السجل', 'Record type')}>
        {tabs.map((item) => (
          <button key={item.id} type="button" aria-pressed={tab === item.id}
            onClick={() => onFilterChange({ section: item.id === 'refunds' ? 'returns' : item.id === 'sales' ? undefined : 'expenses' })}>
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'expenses' ? (
        <div className={styles.spending}>
          <dl className={styles.totals}>
            <div><dt>{t('إجمالي المصاريف', 'Total expenses')}</dt><dd>{formatMoney(model.expenses.expense_total, english)}</dd></div>
            <div><dt>{t('إجمالي دفعات التجّار', 'Total vendor payments')}</dt><dd>{formatMoney(model.expenses.vendor_payment_total, english)}</dd></div>
          </dl>
          <a href={`${import.meta.env.BASE_URL}expenses-vendors`}>{t('المصاريف والدفعات', 'Expenses & Payments')}</a>
        </div>
      ) : days.length ? (
        <div className={styles.ledger}>
          {days.map((day) => {
            const rows = day.rows.filter((row) => row.kind === (refunds ? 'refund' : 'sale'));
            return (
              <section key={day.key} className={styles.day}>
                <header>
                  <h3>{formatDay(day.key, english, 'UTC')}</h3>
                  <span>{t('عدد العمليات', 'Transactions')} · {rows.length}</span>
                  <strong>{formatMoneyCents(refunds ? day.refunds : day.sales, english)}</strong>
                </header>
                <div className={parts.tableWrap} role="region" aria-label={formatDay(day.key, english, 'UTC')} tabIndex={0}>
                  <table className={parts.table}>
                    <thead><tr>
                      <th scope="col">{t('الوقت', 'Time')}</th>
                      <th scope="col">{refunds ? t('رقم الطلب', 'Order') : t('المرجع', 'Reference')}</th>
                      <th scope="col">{refunds ? t('سجّله', 'Recorded by') : t('القناة', 'Channel')}</th>
                      {refunds || role !== 'branch' ? <th scope="col">{refunds ? t('متجر ردّ المبلغ', 'Paid at') : t('المتجر', 'Store')}</th> : null}
                      <th scope="col" className={parts.num}>{refunds ? t('المبلغ', 'Amount') : t('قيمة البيع', 'Sale value')}</th>
                    </tr></thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={`${row.channel ?? row.kind}-${row.id}`}>
                          <td><time dateTime={row.at}>{formatTime(row.at, english, model.timeZone)}</time></td>
                          <td><bdi dir="ltr">{row.reference ?? '—'}</bdi></td>
                          <td>{refunds ? <bdi>{row.recorded_by ?? '—'}</bdi> : row.channel === 'online' ? t('أونلاين', 'Online') : t('حضوري', 'In store')}</td>
                          {refunds || role !== 'branch' ? <td><bdi>{row.store?.name ?? '—'}</bdi></td> : null}
                          <td className={parts.num}>{formatMoneyCents(row.cents, english)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      ) : <EmptyBlock icon={ReceiptText} title={refunds ? t('لا مبالغ مردودة في هذه الفترة.', 'No refunds in this period.') : t('لا مبيعات في هذه الفترة.', 'No sales in this period.')} />}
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
        <h3 id="report-mix">{t('توزيع البيع بين القناتين', 'Sales by channel')}</h3>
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
        <h3 id="report-facts">{t('مؤشرات الفترة', 'Period indicators')}</h3>
        <dl className={styles.facts}>
          <div><dt>{t('عدد المبيعات', 'Number of sales')}</dt><dd>{model.saleCount}</dd></div>
          <div><dt>{t('متوسط قيمة البيع', 'Average sale')}</dt><dd>{money(average)}</dd></div>
          <div><dt>{t('نسبة المردود من مبيعات الأونلاين', 'Online refunds ÷ online sales')}</dt><dd>{refundRatio === null ? '—' : `${refundRatio}%`}</dd></div>
          <div><dt>{t('أعلى يوم بيع', 'Best sales day')}</dt><dd>{best?.sales ? `${formatShortDay(best.key, english)} · ${money(best.sales)}` : '—'}</dd></div>
        </dl>
      </section>
      <section className={`${styles.panel} ${styles.wide}`} aria-labelledby="report-sites">
        <h3 id="report-sites">{t('ترتيب المتاجر حسب قيمة البيع', 'Stores ranked by sale value')}</h3>
        {model.sites.length ? (
          <ol className={styles.ranking}>
            {model.sites.map((site) => (
              <li key={site.id}>
                <span><bdi>{site.name ?? t('المتجر الإلكتروني', 'Online store')}</bdi></span>
                <span className={styles.rankBar}><span style={{ inlineSize: `${(site.sales / maxSite) * 100}%` }} /></span>
                <strong>{money(site.sales)}</strong>
              </li>
            ))}
          </ol>
        ) : <p className={styles.muted}>{t('لا مبيعات في هذه الفترة.', 'No sales in this period.')}</p>}
      </section>
      <section className={`${styles.panel} ${styles.wide}`} aria-labelledby="report-products">
        <h3 id="report-products">{t('أكثر المنتجات مبيعاً', 'Best-selling products')}</h3>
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
  const fetchReport = useCallback((signal) => api.report({ from, to, storeId, signal }), [api, from, to, storeId]);
  const load = useReportLoad(fetchReport, `${role}:${from}:${to}:${storeId}:${revision}`, 'SalesReport');
  const model = useMemo(() => (load.data ? deriveSales(load.data, from, to) : null), [load.data, from, to]);
  const money = (cents) => formatMoneyCents(cents, english);
  const empty = model && !model.sales.length && !model.refunds.length;
  const scope = role === 'branch'
    ? t('مبيعات فرعك الحضورية', 'Your branch\'s in-store sales')
    : role === 'online' ? t('مبيعات المتجر الإلكتروني فقط', 'Online store sales only') : t('كل المتاجر أو متجر واحد حسب اختيارك', 'All stores or one selected store');

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="report-sales-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h2 id="report-sales-title">{t('لوحة المبيعات', 'Sales overview')}</h2>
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
        <PeriodControl from={from} to={to} onChange={setPeriod} english={english} idPrefix="report-sales" />
        {role === 'admin' && stores.data ? <SiteFilter stores={stores.data} storeId={storeId} onChange={setStore} english={english} /> : null}
      </div>
      {stores.status === 'error' ? <ErrorBlock error={stores.error} english={english} onRetry={refresh} /> : null}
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
          {role === 'admin' && view === 'analytics' ? <Analytics model={model} english={english} /> : <Details model={model} role={role} section={section} onFilterChange={onFilterChange} english={english} />}
        </div>
      ) : null}
    </section>
  );
}
