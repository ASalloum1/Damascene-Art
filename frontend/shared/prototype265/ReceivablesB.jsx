// PROTOTYPE ONLY (#265). «المستحقّات», variant B: «سجل لكل فرع».
// A cycle strip states where every dollar the branches paid for online returns is now
// (paid out → sent → counted in, or short → released). Below it, one ledger per branch:
// its balance bar, the action this role may take, and each payment with its movement.
// The branch manager sees its own ledger, with payments waiting for its count first.
// The duplicate receivables view in «المبيعات» (section=settlements) is removed in B.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, WalletCards } from 'lucide-react';
import { deriveReceivables, EMPTY_SETTLEMENTS } from './receivablesModel.js';
import { formatDateTime, formatMoney, formatMoneyCents } from './reportFormat.js';
import { EmptyBlock, ErrorBlock, LoadingBlock, RefreshButton, SendForm, SettlementActions, SettlementTimeline, StatusBadge, tr } from './ReportParts.jsx';
import { useReportLoad } from './useReportLoad.js';
import parts from './parts.module.css';
import styles from './ReceivablesB.module.css';

function CycleStrip({ totals, role, english }) {
  const t = tr(english);
  const money = (cents) => formatMoneyCents(cents, english);
  const steps = [
    { id: 'accrued', label: role === 'branch' ? t('دفعتَه عن مرتجعات أونلاين', 'You paid for online returns') : t('دفعته الفروع عن مرتجعات أونلاين', 'Branches paid for online returns'), value: totals.accrued },
    { id: 'received', label: t('وصل فعلاً بعد العدّ', 'Counted in so far'), value: totals.received },
    { id: 'transit', label: t('بالطريق', 'In transit'), value: totals.inTransit },
    { id: 'shortage', label: t('نقص قيد المتابعة', 'Shortfall open'), value: totals.shortage },
    { id: 'receivable', label: role === 'branch' ? t('المتبقي لك', 'Still owed to you') : t('المتبقي للفروع', 'Still owed to branches'), value: totals.receivable },
  ];
  return (
    <dl className={styles.cycle} aria-label={t('دورة التسديد', 'Settlement cycle')}>
      {steps.map((step) => (
        <div key={step.id} data-step={step.id}>
          <dt>{step.label}</dt>
          <dd>{money(step.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function BalanceBar({ branch, english }) {
  const t = tr(english);
  const total = Math.max(1, branch.accrued);
  const segments = [
    ['received', branch.received, t('وصل', 'Received')],
    ['transit', branch.inTransit, t('بالطريق', 'In transit')],
    ['shortage', branch.shortage, t('نقص', 'Short')],
    ['available', branch.available, t('متاح للإرسال', 'Available to send')],
  ];
  return (
    <div className={styles.bar} role="img" aria-label={segments.map(([, value, label]) => `${label} ${formatMoneyCents(value, english)}`).join('، ')}>
      {segments.map(([id, value]) => (value > 0 ? <span key={id} data-part={id} style={{ inlineSize: `${(value / total) * 100}%` }} /> : null))}
    </div>
  );
}

function PaymentRow({ settlement, role, english, api, onDone, notify, userName, showBranch }) {
  const t = tr(english);
  return (
    <li id={`dashboard-settlement-${settlement.id}`} tabIndex={-1} className={styles.payment} data-status={settlement.status}>
      <div className={styles.paymentHead}>
        <div>
          <strong><bdi>{settlement.reference}</bdi>{showBranch ? ` · ${settlement.branch?.name}` : ''}</strong>
          <span>{formatDateTime(settlement.sent_at, english)}</span>
        </div>
        <StatusBadge status={settlement.status} english={english} />
      </div>
      <dl className={styles.paymentFacts}>
        <div><dt>{t('أُرسل', 'Sent')}</dt><dd>{formatMoney(settlement.sent_amount, english)}</dd></div>
        <div><dt>{t('وصل', 'Received')}</dt><dd>{formatMoney(settlement.received_amount, english)}</dd></div>
        {Number(settlement.released_amount) > 0 ? <div><dt>{t('حُرّر', 'Released')}</dt><dd>{formatMoney(settlement.released_amount, english)}</dd></div> : null}
        <div><dt>{t('متبقٍ عليها', 'Outstanding')}</dt><dd>{formatMoney(settlement.outstanding_amount, english)}</dd></div>
      </dl>
      <SettlementTimeline settlement={settlement} english={english} compact />
      <SettlementActions settlement={settlement} role={role} english={english} api={api} onDone={onDone} notify={notify} userName={userName} />
    </li>
  );
}

function BranchLedger({ branch, role, english, api, onDone, notify, defaultOpen }) {
  const t = tr(english);
  return (
    <details className={styles.ledger} open={defaultOpen}>
      <summary>
        <span className={styles.ledgerName}>
          <strong>{branch.name}</strong>
          {branch.open.length ? <small>{t(`دفعات مفتوحة: ${branch.open.length}`, `${branch.open.length} open ${branch.open.length === 1 ? 'payment' : 'payments'}`)}</small> : <small>{t('لا دفعات مفتوحة', 'No open payments')}</small>}
        </span>
        <BalanceBar branch={branch} english={english} />
        <span className={styles.ledgerFigure}>
          <small>{t('المتبقي للفرع', 'Owed to branch')}</small>
          <strong>{formatMoneyCents(branch.receivable, english)}</strong>
        </span>
      </summary>
      <div className={styles.ledgerBody}>
        <dl className={styles.branchFacts}>
          <div><dt>{t('دفعه عن مرتجعات', 'Paid for returns')}</dt><dd>{formatMoneyCents(branch.accrued, english)}</dd></div>
          <div><dt>{t('وصله', 'Received')}</dt><dd>{formatMoneyCents(branch.received, english)}</dd></div>
          <div><dt>{t('بالطريق', 'In transit')}</dt><dd>{formatMoneyCents(branch.inTransit, english)}</dd></div>
          <div><dt>{t('نقص قيد المتابعة', 'Shortfall open')}</dt><dd>{formatMoneyCents(branch.shortage, english)}</dd></div>
          <div><dt>{t('متاح للإرسال', 'Available to send')}</dt><dd>{formatMoneyCents(branch.available, english)}</dd></div>
        </dl>
        {role === 'online' ? <SendForm branch={branch.raw} english={english} api={api} onDone={onDone} notify={notify} /> : null}
        {branch.settlements.length ? (
          <ol className={styles.payments}>
            {branch.settlements.map((settlement) => <PaymentRow key={settlement.id} settlement={settlement} role={role} english={english} api={api} onDone={onDone} notify={notify} />)}
          </ol>
        ) : <p className={styles.muted}>{t('لم تُرسل دفعات لهذا الفرع بعد.', 'No payments sent to this branch yet.')}</p>}
      </div>
    </details>
  );
}

export default function ReceivablesB({ role, english, api, notify, userName, focusSettlementId }) {
  const t = tr(english);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  const load = useReportLoad((signal) => api.settlements(signal), `settlements:${revision}`, EMPTY_SETTLEMENTS, 'Prototype265.ReceivablesB');
  const model = useMemo(() => (load.data ? deriveReceivables(load.data, role) : null), [load.data, role]);

  useEffect(() => {
    if (!model || !focusSettlementId) return;
    const target = document.getElementById(`dashboard-settlement-${focusSettlementId}`);
    target?.closest('details')?.setAttribute('open', '');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [model, focusSettlementId]);

  const title = role === 'branch' ? t('مستحقّاتي على الأونلاين', 'What online owes this branch') : t('مستحقّات الفروع', 'Branch dues');
  const lead = role === 'branch'
    ? t('ما دفعتَه للزبائن عن مرتجعات أونلاين يعود إليك بدفعات من الأونلاين. عدّ كل دفعة عند وصولها وسجّل ما استلمته فعلاً.', 'What you refunded for online returns comes back in payments from online. Count each payment when it arrives and record what you actually received.')
    : role === 'online'
      ? t('أرسل من المتاح لكل فرع وتابع كل دفعة حتى يعدّها الفرع. ما بالطريق أو الناقص يبقى محجوزاً.', 'Send from what each branch may receive and follow each payment until the branch counts it. What is in transit or short stays held.')
      : t('تابع أرصدة الفروع وكل دفعة وحركتها. استلم بنفسك عند الحاجة، أو حرّر نقصاً لن يصل.', 'Follow every branch balance and payment. Receive cash yourself when needed, or release a shortfall that will not arrive.');

  const branchView = role === 'branch' && model?.branches[0];
  const waiting = branchView ? branchView.open : [];
  const history = branchView ? branchView.settlements.filter((settlement) => !waiting.includes(settlement)) : [];

  return (
    <section className={`${parts.surface} ${styles.page}`} aria-labelledby="p265-recv-b-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <div className={parts.head}>
        <div>
          <h2 id="p265-recv-b-title">{title}</h2>
          <p>{lead}</p>
        </div>
        <RefreshButton onClick={refresh} english={english} busy={load.status === 'loading'} />
      </div>
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !model ? <LoadingBlock english={english} /> : null}
      {model ? (
        <div className={styles.body} aria-busy={load.status === 'loading'}>
          <CycleStrip totals={model.totals} role={role} english={english} />
          {role === 'admin' && model.shortages.length ? (
            <section className={styles.followUp} aria-labelledby="p265-recv-b-short">
              <h3 id="p265-recv-b-short"><AlertTriangle size={18} aria-hidden="true" />{t('نقص ينتظر قرارك', 'Shortfalls waiting for you')}</h3>
              <ul>
                {model.shortages.map((settlement) => (
                  <li key={settlement.id}>
                    <a href={`#dashboard-settlement-${settlement.id}`} onClick={(event) => {
                      event.preventDefault();
                      const target = document.getElementById(`dashboard-settlement-${settlement.id}`);
                      target?.closest('details')?.setAttribute('open', '');
                      target?.focus({ preventScroll: true });
                      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }}><bdi>{settlement.reference}</bdi> · {settlement.branch?.name}</a>
                    <span>{t(`ناقص ${formatMoney(settlement.outstanding_amount, english)} منذ ${formatDateTime(settlement.events?.at(-1)?.at, english)}`, `${formatMoney(settlement.outstanding_amount, english)} short since ${formatDateTime(settlement.events?.at(-1)?.at, english)}`)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {role === 'branch' ? (
            branchView ? (
              <>
                <section className={styles.block} aria-labelledby="p265-recv-b-waiting">
                  <h3 id="p265-recv-b-waiting">{t('بانتظار عدّك وتأكيدك', 'Waiting for your count')}</h3>
                  {waiting.length ? (
                    <ol className={styles.payments}>
                      {waiting.map((settlement) => <PaymentRow key={settlement.id} settlement={settlement} role={role} english={english} api={api} onDone={refresh} notify={notify} userName={userName} />)}
                    </ol>
                  ) : <p className={styles.muted}>{t('لا دفعات بالطريق إليك الآن.', 'No payments are on their way to you now.')}</p>}
                </section>
                <section className={styles.block} aria-labelledby="p265-recv-b-history">
                  <h3 id="p265-recv-b-history">{t('الدفعات المكتملة', 'Completed payments')}</h3>
                  {history.length ? (
                    <ol className={styles.payments}>
                      {history.map((settlement) => <PaymentRow key={settlement.id} settlement={settlement} role={role} english={english} api={api} onDone={refresh} notify={notify} />)}
                    </ol>
                  ) : <EmptyBlock icon={WalletCards} title={t('لا دفعات مكتملة بعد', 'No completed payments yet')}>{t('تظهر هنا كل دفعة بعد عدّها كاملة أو حسم نقصها.', 'Each payment appears here once counted in full or its shortfall is released.')}</EmptyBlock>}
                </section>
              </>
            ) : <EmptyBlock icon={WalletCards} title={t('لا مستحقّات لهذا الفرع', 'Nothing is owed to this branch')}>{t('يظهر هنا ما تدفعه عن مرتجعات أونلاين وكل دفعة تسديد تصلك.', 'What you pay for online returns and every settlement payment appear here.')}</EmptyBlock>
          ) : (
            <section className={styles.block} aria-labelledby="p265-recv-b-branches">
              <h3 id="p265-recv-b-branches">{t('سجل كل فرع', 'Ledger per branch')}</h3>
              {model.branches.length ? model.branches.map((branch) => (
                <BranchLedger key={branch.id} branch={branch} role={role} english={english} api={api} onDone={refresh} notify={notify} defaultOpen={branch.open.length > 0 || model.branches.length === 1} />
              )) : <EmptyBlock icon={WalletCards} title={t('لا فروع لها مستحقّات', 'No branch has dues')}>{t('يظهر الفرع هنا عندما يدفع لزبون عن مرتجع أونلاين.', 'A branch appears here once it refunds a customer for an online return.')}</EmptyBlock>}
            </section>
          )}
        </div>
      ) : null}
    </section>
  );
}
