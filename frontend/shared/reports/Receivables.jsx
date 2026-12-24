import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { WalletCards } from 'lucide-react';
import StaffDialogClose from '../StaffDialogClose.jsx';
import { deriveReceivables, STATUS, STATUS_ORDER } from './receivablesModel.js';
import { tr, formatDateTime, formatMoney, formatMoneyCents } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, SendForm, SettlementActions, SettlementTimeline, StatusBadge } from './ReportParts.jsx';
import { UnsavedChangesContext, useUnsavedChanges } from '../unsavedChanges.js';
import { useTabKeys } from '../useTabKeys.js';
import { useReportLoad } from './useReportLoad.js';
import parts from './parts.module.css';
import styles from './Receivables.module.css';

// The width where the board becomes one column behind the state tabs (Receivables.module.css).
const phone = window.matchMedia('(max-width: 760px)');
const lanePanelId = (lane) => `report-recv-lane-${lane}`;

function subscribePhone(onChange) {
  phone.addEventListener('change', onChange);
  return () => phone.removeEventListener('change', onChange);
}

function BalancesTable({ model, role, english }) {
  const t = tr(english);
  const money = (cents) => formatMoneyCents(cents, english);
  return (
    <div className={parts.tableWrap} role="region" aria-label={t('أرصدة الفروع', 'Branch balances')} tabIndex={0}>
      <table className={`${parts.table} ${parts.centered}`}>
        <thead><tr>
          <th scope="col">{t('الفرع', 'Branch')}</th>
          <th scope="col" className={parts.num}>{t('دفعه عن مرتجعات', 'Paid for returns')}</th>
          <th scope="col" className={parts.num}>{t('المتبقي له', 'Still owed')}</th>
          {role === 'branch' ? null : <th scope="col" className={parts.num}>{t('متاح للإرسال', 'Available')}</th>}
          <th scope="col" className={parts.num}>{t('نقص', 'Short')}</th>
          <th scope="col" className={parts.num}>{t('بالطريق', 'In transit')}</th>
          <th scope="col" className={parts.num}>{t('وصله', 'Received')}</th>
        </tr></thead>
        <tbody>
          {model.branches.map((branch) => (
            <tr key={branch.id}>
              <th scope="row"><bdi>{branch.name}</bdi></th>
              <td className={parts.num}>{money(branch.accrued)}</td>
              <td className={parts.num}><strong>{money(branch.due)}</strong></td>
              {role === 'branch' ? null : <td className={parts.num}>{money(branch.available)}</td>}
              <td className={parts.num}>{branch.shortage ? <strong className={styles.short}>{money(branch.shortage)}</strong> : money(0)}</td>
              <td className={parts.num}>{money(branch.inTransit)}</td>
              <td className={parts.num}>{money(branch.received)}</td>
            </tr>
          ))}
        </tbody>
        {model.branches.length > 1 ? (
          <tfoot><tr>
            <th scope="row">{t('الكل', 'All')}</th>
            <td className={parts.num}>{money(model.totals.accrued)}</td>
            <td className={parts.num}>{money(model.totals.due)}</td>
            {role === 'branch' ? null : <td className={parts.num}>{money(model.totals.available)}</td>}
            <td className={parts.num}>{money(model.totals.shortage)}</td>
            <td className={parts.num}>{money(model.totals.inTransit)}</td>
            <td className={parts.num}>{money(model.totals.received)}</td>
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
    <section className={styles.newPayment} aria-labelledby="report-recv-new">
      <h2 id="report-recv-new">{t('دفعة جديدة', 'New payment')}</h2>
      <label htmlFor="report-recv-branch">{t('إلى الفرع', 'To branch')}</label>
      <select id="report-recv-branch" value={String(branch.id)} onChange={(event) => setBranchId(event.target.value)}>
        {model.branches.map((item) => <option key={item.id} value={item.id}>{`\u2068${item.name}\u2069`} · {t('متاح', 'available')} {formatMoneyCents(item.available, english)}</option>)}
      </select>
      <SendForm key={branch.id} branch={branch.raw} english={english} api={api} onDone={onDone} notify={notify} />
    </section>
  );
}

function Detail({ settlement, role, english, api, onDone, notify, userName, onClose }) {
  const t = tr(english);
  const dialog = useRef(null);
  const [edited, setEdited] = useState(false);
  const { requestClose } = useUnsavedChanges(edited, onClose);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className={styles.detail} data-staff-popup="" aria-labelledby="report-recv-detail"
      id={`dashboard-settlement-${settlement.id}`}
      onInput={(event) => setEdited([...event.currentTarget.querySelectorAll('input, textarea')].some((field) => field.value !== ''))}
      onCancel={(event) => { event.preventDefault(); requestClose(); }}>
      <header data-staff-dialog-header="accent">
        <div>
          <h2 id="report-recv-detail"><bdi dir="ltr">{settlement.reference}</bdi></h2>
          <p><bdi>{settlement.branch?.name}</bdi> · {t('أرسلها', 'sent by')} <bdi>{settlement.sent_by ?? '—'}</bdi></p>
        </div>
        <StaffDialogClose label={t('إغلاق التفاصيل', 'Close details')} onClose={requestClose} />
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
          : t('وصل أقل مما أُرسل. يتابع مدير المتاجر النقص: يستلمه أو يحرّره.', 'Less arrived than was sent. The Stores Manager follows the shortfall: receives it or releases it.')}</p>
      ) : null}
    </dialog>
  );
}

export default function Receivables({ role, english, api, notify, userName, navigationOptions, onFilterChange }) {
  const t = tr(english);
  const [revision, setRevision] = useState(0);
  const onPhone = useSyncExternalStore(subscribePhone, () => phone.matches);
  const mobileLane = STATUS_ORDER.includes(navigationOptions.lane) ? navigationOptions.lane : 'in_transit';
  const refresh = () => setRevision((value) => value + 1);
  const load = useReportLoad(api.settlements, `${role}:${revision}`, 'Receivables');
  const model = useMemo(() => (load.data ? deriveReceivables(load.data, role) : null), [load.data, role]);
  const selected = model?.settlements.find((item) => item.id === navigationOptions.settlementId);
  // These keep the page, so an amount typed in «دفعة جديدة» stays and nothing asks to discard it.
  const guard = useContext(UnsavedChangesContext);
  const changeAddress = (change) => {
    guard?.release();
    onFilterChange(change);
  };
  const close = () => changeAddress({ settlement: undefined, settlementId: undefined, event: undefined });
  const { listProps, tabProps } = useTabKeys({
    active: mobileLane,
    onSelect: (lane) => changeAddress({ lane: lane === 'in_transit' ? undefined : lane }),
    panelId: lanePanelId,
  });

  const title = role === 'branch' ? t('مستحقّاتي على الأونلاين', 'What online owes this branch') : t('مستحقّات الفروع', 'Branch dues');

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="report-recv-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h1 id="report-recv-title">{title}</h1>
          <p>{t('كل دفعة في عمود حالتها. اختر دفعة لترى حركتها كاملة وما يمكنك فعله بها.', 'Every payment sits in the column of its state. Choose one to see its full movement and what you can do with it.')}</p>
        </div>
      </div>
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !model ? <LoadingBlock english={english} /> : null}
      {model ? (
        <div className={styles.body} aria-busy={load.status === 'loading'}>
          {model.branches.length ? (
            <div className={role === 'online' ? styles.topRow : undefined}>
              <div className={styles.card}><BalancesTable model={model} role={role} english={english} /></div>
              {role === 'online' ? <NewPayment model={model} english={english} api={api} onDone={refresh} notify={notify} /> : null}
            </div>
          ) : null}
          {navigationOptions.settlementId && !selected ? (
            <p role="status">{t('الدفعة المطلوبة غير متاحة.', 'The requested payment is unavailable.')}</p>
          ) : null}
          {model.settlements.length ? (
            <div className={styles.workspace}>
              <div {...listProps} className={styles.phoneLanes} aria-label={t('حالات الدفعات', 'Payment states')}>
                {STATUS_ORDER.map((lane) => (
                  <button key={lane} {...tabProps(lane)} data-lane={lane}>
                    <span className={styles.laneDot} aria-hidden="true" />
                    {STATUS[lane][english ? 'en' : 'ar']}
                    <span className={`${styles.count} centred-digits`}>{model.byStatus[lane].length}</span>
                  </button>
                ))}
              </div>
              <div className={styles.board}>
                {STATUS_ORDER.map((lane) => (
                  <section
                    key={lane}
                    id={lanePanelId(lane)}
                    role={onPhone ? 'tabpanel' : undefined}
                    className={styles.lane}
                    data-lane={lane}
                    data-phone-visible={mobileLane === lane ? '' : undefined}
                    aria-label={STATUS[lane][english ? 'en' : 'ar']}
                  >
                    <header className={styles.laneHead}>
                      <h2 className={styles.laneTitle}>
                        <span className={styles.laneDot} aria-hidden="true" />
                        {STATUS[lane][english ? 'en' : 'ar']}
                        <span className={`${styles.count} centred-digits`}>{model.byStatus[lane].length}</span>
                      </h2>
                    </header>
                    <div className={styles.cards}>
                      {model.byStatus[lane].length === 0 ? (
                        <p className={styles.laneEmpty}>{t('لا دفعات', 'None')}</p>
                      ) : model.byStatus[lane].map((settlement) => (
                        <article key={settlement.id} className={styles.payCard}>
                          <button type="button" className={styles.cardOpen} aria-haspopup="dialog" onClick={() => changeAddress({ settlement: settlement.id, settlementId: undefined, event: undefined })}>
                            <span className={styles.cardTop}>
                              <span className={styles.cardRef}><bdi dir="ltr">{settlement.reference}</bdi></span>
                            </span>
                            {role === 'branch' ? null : <span className={styles.cardTitle}><bdi>{settlement.branch?.name}</bdi></span>}
                            <strong>{formatMoney(lane === 'in_transit' || lane === 'shortage' ? settlement.outstanding_amount : settlement.sent_amount, english)}</strong>
                            <small>{lane === 'shortage' ? t(`ناقص من ${formatMoney(settlement.sent_amount, english)}`, `short of ${formatMoney(settlement.sent_amount, english)}`) : formatDateTime(settlement.sent_at, english)}</small>
                          </button>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
              {selected ? <Detail key={selected.id} settlement={selected} role={role} english={english} api={api} onDone={() => { close(); refresh(); }} notify={notify} userName={userName} onClose={close} /> : null}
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
