// PROTOTYPE ONLY (#265). «المستحقّات», variant C: «متابعة حسب الحالة».
// Every payment sits in the lane of its state (in transit, shortfall open, received,
// released); choosing one opens its full movement and this role's actions beside the
// board. Branch balances sit above as one table. The duplicate receivables view in
// «المبيعات» (section=settlements) is merged here as the board's period filter, which
// uses the same financial report the duplicate read.
import { useMemo, useState } from 'react';
import { WalletCards, X } from 'lucide-react';
import { deriveReceivables, EMPTY_SETTLEMENTS, STATUS_ORDER } from './receivablesModel.js';
import { formatDateTime, formatMoney, formatMoneyCents, presetRange } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, PeriodControl, RefreshButton, SendForm, SettlementActions, SettlementTimeline, STATUS, StatusBadge, tr } from './ReportParts.jsx';
import { useReportLoad } from './useReportLoad.js';
import parts from './parts.module.css';
import styles from './ReceivablesC.module.css';

function BalancesTable({ model, role, english }) {
  const t = tr(english);
  const money = (cents) => formatMoneyCents(cents, english);
  return (
    <div className={parts.tableWrap} role="region" aria-label={t('أرصدة الفروع', 'Branch balances')} tabIndex={0}>
      <table className={parts.table}>
        <thead><tr>
          <th scope="col">{t('الفرع', 'Branch')}</th>
          <th scope="col" className={parts.num}>{t('دفعه عن مرتجعات', 'Paid for returns')}</th>
          <th scope="col" className={parts.num}>{t('وصله', 'Received')}</th>
          <th scope="col" className={parts.num}>{t('بالطريق', 'In transit')}</th>
          <th scope="col" className={parts.num}>{t('نقص', 'Short')}</th>
          <th scope="col" className={parts.num}>{t('المتبقي له', 'Still owed')}</th>
          {role === 'branch' ? null : <th scope="col" className={parts.num}>{t('متاح للإرسال', 'Available')}</th>}
        </tr></thead>
        <tbody>
          {model.branches.map((branch) => (
            <tr key={branch.id}>
              <th scope="row">{branch.name}</th>
              <td className={parts.num}>{money(branch.accrued)}</td>
              <td className={parts.num}>{money(branch.received)}</td>
              <td className={parts.num}>{money(branch.inTransit)}</td>
              <td className={parts.num}>{branch.shortage ? <strong className={styles.short}>{money(branch.shortage)}</strong> : money(0)}</td>
              <td className={parts.num}><strong>{money(branch.receivable)}</strong></td>
              {role === 'branch' ? null : <td className={parts.num}>{money(branch.available)}</td>}
            </tr>
          ))}
        </tbody>
        {model.branches.length > 1 ? (
          <tfoot><tr>
            <th scope="row">{t('الكل', 'All')}</th>
            <td className={parts.num}>{money(model.totals.accrued)}</td>
            <td className={parts.num}>{money(model.totals.received)}</td>
            <td className={parts.num}>{money(model.totals.inTransit)}</td>
            <td className={parts.num}>{money(model.totals.shortage)}</td>
            <td className={parts.num}>{money(model.totals.receivable)}</td>
            {role === 'branch' ? null : <td className={parts.num}>{money(model.totals.available)}</td>}
          </tr></tfoot>
        ) : null}
      </table>
    </div>
  );
}

function NewPayment({ model, english, api, onDone, notify }) {
  const t = tr(english);
  const [branchId, setBranchId] = useState('');
  const branch = model.branches.find((item) => String(item.id) === branchId) ?? model.branches.find((item) => item.available > 0) ?? model.branches[0];
  if (!branch) return null;
  return (
    <section className={styles.newPayment} aria-labelledby="p265-recv-c-new">
      <h3 id="p265-recv-c-new">{t('دفعة جديدة', 'New payment')}</h3>
      <label htmlFor="p265-recv-c-branch">{t('إلى الفرع', 'To branch')}</label>
      <select id="p265-recv-c-branch" value={String(branch.id)} onChange={(event) => setBranchId(event.target.value)}>
        {model.branches.map((item) => <option key={item.id} value={item.id}>{item.name} · {t('متاح', 'available')} {formatMoneyCents(item.available, english)}</option>)}
      </select>
      <SendForm key={branch.id} branch={branch.raw} english={english} api={api} onDone={onDone} notify={notify} />
    </section>
  );
}

function Detail({ settlement, role, english, api, onDone, notify, userName, onClose }) {
  const t = tr(english);
  return (
    <aside className={styles.detail} aria-labelledby="p265-recv-c-detail" id={`dashboard-settlement-${settlement.id}`} tabIndex={-1}>
      <header>
        <div>
          <h3 id="p265-recv-c-detail"><bdi>{settlement.reference}</bdi></h3>
          <p>{settlement.branch?.name} · {t('أرسلها', 'sent by')} {settlement.sent_by ?? '—'}</p>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('إغلاق التفاصيل', 'Close details')}><X size={18} aria-hidden="true" /></button>
      </header>
      <StatusBadge status={settlement.status} english={english} />
      <dl className={styles.detailFacts}>
        <div><dt>{t('أُرسل', 'Sent')}</dt><dd>{formatMoney(settlement.sent_amount, english)}</dd></div>
        <div><dt>{t('وصل', 'Received')}</dt><dd>{formatMoney(settlement.received_amount, english)}</dd></div>
        <div><dt>{t('حُرّر', 'Released')}</dt><dd>{formatMoney(settlement.released_amount, english)}</dd></div>
        <div><dt>{t('متبقٍ', 'Outstanding')}</dt><dd>{formatMoney(settlement.outstanding_amount, english)}</dd></div>
      </dl>
      <SettlementTimeline settlement={settlement} english={english} />
      <SettlementActions settlement={settlement} role={role} english={english} api={api} onDone={onDone} notify={notify} userName={userName} />
      {role === 'online' && ['in_transit', 'shortage'].includes(settlement.status) ? (
        <p className={styles.note}>{settlement.status === 'in_transit'
          ? t('ينتظر الفرع عدّ الدفعة. يبقى المبلغ محجوزاً حتى يُسجل الاستلام.', 'The branch has not counted it yet. The amount stays held until the receipt is recorded.')
          : t('وصل أقل مما أُرسل. يتابع الأدمن النقص: يستلمه أو يحرّره.', 'Less arrived than was sent. The admin follows the shortfall: receives it or releases it.')}</p>
      ) : null}
    </aside>
  );
}

export default function ReceivablesC({ role, english, api, notify, userName, focusSettlementId }) {
  const t = tr(english);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState(focusSettlementId ? String(focusSettlementId) : '');
  const [mobileLane, setMobileLane] = useState('in_transit');
  const [period, setPeriod] = useState(null);
  const refresh = () => setRevision((value) => value + 1);
  const load = useReportLoad((signal) => api.settlements(signal), `settlements:${revision}`, EMPTY_SETTLEMENTS, 'Prototype265.ReceivablesC');
  const periodKey = period ? `${period.from}:${period.to}:${revision}` : 'none';
  const periodLoad = useReportLoad((signal) => (period ? api.report({ from: period.from, to: period.to, signal }) : Promise.resolve(null)), periodKey, null, 'Prototype265.ReceivablesC.period');
  const model = useMemo(() => (load.data ? deriveReceivables(load.data, role) : null), [load.data, role]);
  const periodIds = period && periodLoad.data ? new Set((periodLoad.data.settlements ?? []).map((settlement) => settlement.id)) : null;
  const visible = (settlement) => !periodIds || periodIds.has(settlement.id);
  const selected = model?.settlements.find((settlement) => String(settlement.id) === selectedId) ?? null;

  const title = role === 'branch' ? t('مستحقّاتي على الأونلاين', 'What online owes this branch') : t('مستحقّات الفروع', 'Branch dues');

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="p265-recv-c-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h2 id="p265-recv-c-title">{title}</h2>
          <p>{t('كل دفعة في عمود حالتها. اختر دفعة لترى حركتها كاملة وما يمكنك فعله بها.', 'Every payment sits in the column of its state. Choose one to see its full movement and what you can do with it.')}</p>
        </div>
        <RefreshButton onClick={refresh} english={english} busy={load.status === 'loading'} />
      </div>
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !model ? <LoadingBlock english={english} /> : null}
      {model ? (
        <div className={styles.body} aria-busy={load.status === 'loading'}>
          {model.branches.length ? (
            <div className={role === 'online' ? styles.topRow : undefined}>
              <section className={styles.card} aria-label={t('أرصدة الفروع', 'Branch balances')}><BalancesTable model={model} role={role} english={english} /></section>
              {role === 'online' ? <NewPayment model={model} english={english} api={api} onDone={refresh} notify={notify} /> : null}
            </div>
          ) : null}
          <div className={styles.filterRow}>
            <div className={parts.segmented} role="group" aria-label={t('الدفعات المعروضة', 'Payments shown')}>
              <button type="button" className={parts.segment} aria-pressed={!period} onClick={() => setPeriod(null)}>{t('كل الدفعات', 'All payments')}</button>
              <button type="button" className={parts.segment} aria-pressed={Boolean(period)} onClick={() => setPeriod(period ?? presetRange('week'))}>{t('دفعات فترة', 'A period')}</button>
            </div>
            {period ? <PeriodControl from={period.from} to={period.to} onChange={setPeriod} english={english} idPrefix="p265-recv-c" /> : null}
            {period && periodLoad.status === 'loading' ? <span className={styles.muted} role="status">{t('جارٍ تحديد دفعات الفترة…', 'Finding the period\'s payments…')}</span> : null}
            {period && periodLoad.status === 'error' ? <span className={styles.short} role="alert">{t('تعذّر تحميل الفترة، تظهر كل الدفعات.', 'The period could not load; all payments are shown.')}</span> : null}
          </div>
          {model.settlements.length ? (
            <div className={`${styles.workspace} ${selected ? styles.withDetail : ''}`}>
              <div className={styles.laneTabs} role="tablist" aria-label={t('حالات الدفعات', 'Payment states')}>
                {STATUS_ORDER.map((status) => (
                  <button key={status} type="button" role="tab" aria-selected={mobileLane === status} onClick={() => setMobileLane(status)}>
                    {STATUS[status][english ? 'en' : 'ar']} <span>{model.byStatus[status].filter(visible).length}</span>
                  </button>
                ))}
              </div>
              <div className={styles.board}>
                {STATUS_ORDER.map((status) => {
                  const items = model.byStatus[status].filter(visible);
                  return (
                    <section key={status} className={styles.lane} data-status={status} data-mobile-active={mobileLane === status} aria-labelledby={`p265-lane-${status}`}>
                      <h3 id={`p265-lane-${status}`}>{STATUS[status][english ? 'en' : 'ar']} <span>{items.length}</span></h3>
                      {items.length ? (
                        <ul>
                          {items.map((settlement) => (
                            <li key={settlement.id}>
                              <button type="button" className={styles.payCard} aria-pressed={selectedId === String(settlement.id)} onClick={() => setSelectedId(String(settlement.id))}>
                                <span className={styles.payRef}><bdi>{settlement.reference}</bdi></span>
                                {role === 'branch' ? null : <span className={styles.payBranch}>{settlement.branch?.name}</span>}
                                <strong>{formatMoney(status === 'in_transit' || status === 'shortage' ? settlement.outstanding_amount : settlement.sent_amount, english)}</strong>
                                <small>{status === 'shortage' ? t(`ناقص من ${formatMoney(settlement.sent_amount, english)}`, `short of ${formatMoney(settlement.sent_amount, english)}`) : formatDateTime(settlement.sent_at, english)}</small>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : <p className={styles.laneEmpty}>{t('لا دفعات', 'None')}</p>}
                    </section>
                  );
                })}
              </div>
              {selected ? <Detail settlement={selected} role={role} english={english} api={api} onDone={refresh} notify={notify} userName={userName} onClose={() => setSelectedId('')} /> : null}
            </div>
          ) : (
            <EmptyBlock icon={WalletCards} title={t('لا دفعات تسديد بعد', 'No settlement payments yet')}>
              {role === 'online' ? t('أرسل أول دفعة من «دفعة جديدة» عندما يكون للفرع مبلغ متاح.', 'Send the first one from «New payment» once a branch has an amount available.') : t('تظهر هنا الدفعات التي يرسلها الأونلاين لتسديد ما دفعه الفرع عن المرتجعات.', 'Payments the online store sends to repay what branches paid for returns appear here.')}
            </EmptyBlock>
          )}
        </div>
      ) : null}
    </section>
  );
}
