import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Send, WalletCards } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate } from '../utils/formatters.js';
import { branchDueAmount } from '../../../shared/reports/receivablesModel.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import styles from './BranchSettlementsPage.module.css';

const STATUS_LABELS = {
  in_transit: 'بالطريق',
  shortage: 'فرق قيد التحقق',
  received: 'مكتمل الاستلام',
  resolved: 'حُسم النقص',
};

function makeKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function SummaryFacts({ summary }) {
  const facts = [
    ['مستحق الفرع', branchDueAmount(summary)],
    ['بالطريق', summary?.in_transit_amount],
    ['فرق قيد التحقق', summary?.shortage_amount],
    ['متاح للإرسال', summary?.available_amount],
  ];

  return (
    <dl className={styles.summaryFacts}>
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formatCurrency(value ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

function SettlementHistory({ settlements }) {
  if (!settlements?.length) {
    return <p className={styles.emptyInline}>لا توجد دفعات مسجلة حتى الآن.</p>;
  }

  return (
    <div className={styles.history} aria-label="سجل الدفعات">
      {settlements.map((settlement) => (
        <article id={`dashboard-settlement-${settlement.id}`} tabIndex={-1} className={styles.settlement} key={settlement.id} data-status={settlement.status}>
          <header className={styles.settlementHeader}>
            <div>
              <h3><bdi dir="ltr">{settlement.reference}</bdi></h3>
              <p><bdi>{settlement.branch?.name}</bdi> · {formatDate(settlement.sent_at)}</p>
            </div>
            <span className={styles.status} data-status={settlement.status}>{STATUS_LABELS[settlement.status] || settlement.status}</span>
          </header>
          <dl className={styles.settlementFacts}>
            <div><dt>أُرسل</dt><dd>{formatCurrency(settlement.sent_amount)}</dd></div>
            <div><dt>وصل فعلياً</dt><dd>{formatCurrency(settlement.received_amount)}</dd></div>
            <div><dt>قيد المتابعة</dt><dd>{formatCurrency(settlement.outstanding_amount)}</dd></div>
          </dl>
          <SettlementEvents settlement={settlement} />
        </article>
      ))}
    </div>
  );
}

function SettlementEvents({ settlement }) {
  if (!settlement.events?.length) return null;

  return (
    <ol className={styles.events} aria-label={`حركة ${settlement.reference}`}>
      {settlement.events.map((event) => (
        <li key={event.id}>
          {event.type === 'receipt' ? (
            <><strong>استلام {formatCurrency(event.amount)}</strong><span>المستلم: <bdi>{event.actual_recipient}</bdi> · الموقع: <bdi>{event.received_at_store?.name}</bdi></span></>
          ) : (
            <><strong>تحرير {formatCurrency(event.amount)} من الفرق</strong><span dir="auto">{event.reason}</span></>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function BranchSettlementsPage({ navigationOptions = {} }) {
  const { user } = useAuth();
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const isOnlineManager = user?.role === 'online-manager';
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionErrors, setActionErrors] = useState({});
  const [revision, setRevision] = useState(0);
  const [amountDrafts, setAmountDrafts] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const actionKeys = useRef({});

  useEffect(() => {
    if (!isLoading && data && navigationOptions.settlementId) {
      focusDashboardRecord(`dashboard-settlement-${navigationOptions.settlementId}`);
    }
  }, [data, isLoading, navigationOptions.settlementId]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    request('settlements', controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setLoadError(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('BranchSettlementsPage: failed to load settlements', { status: error?.status, message: error?.message });
        setLoadError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [request, revision]);

  function refresh() {
    setIsLoading(true);
    setRevision((value) => value + 1);
  }

  async function sendToBranch(event, branch) {
    event.preventDefault();
    const amount = amountDrafts[branch.id] || '';
    const actionId = `send:${branch.id}`;
    setBusyAction(actionId);
    clearActionError(actionId);
    if (!actionKeys.current[actionId]) actionKeys.current[actionId] = makeKey();
    try {
      await request('sendSettlement', {
        branch_store_id: branch.id,
        amount,
        idempotency_key: actionKeys.current[actionId],
      });
      delete actionKeys.current[actionId];
      setAmountDrafts((current) => ({ ...current, [branch.id]: '' }));
      showToast({ message: <>أُرسلت دفعة إلى <bdi>{branch.name}</bdi></>, type: 'success' });
      refresh();
    } catch (error) {
      console.error('BranchSettlementsPage.sendToBranch: failed to send settlement', { branchStoreId: branch.id, status: error?.status, message: error?.message });
      setActionErrors((current) => ({ ...current, [actionId]: error?.status === 422
        ? 'تغيّر المبلغ المتاح. حدّث الصفحة ثم راجع الرصيد.'
        : 'تعذّر إرسال الدفعة. أعد المحاولة، وسيبقى رقم العملية ثابتاً.' }));
    } finally {
      setBusyAction('');
    }
  }

  async function receiveAtBranch(event, settlement) {
    event.preventDefault();
    const amount = amountDrafts[settlement.id] || '';
    const actionId = `receipt:${settlement.id}`;
    setBusyAction(actionId);
    clearActionError(actionId);
    if (!actionKeys.current[actionId]) actionKeys.current[actionId] = makeKey();
    try {
      await request('receiveSettlement', settlement.id, {
        amount,
        idempotency_key: actionKeys.current[actionId],
      });
      delete actionKeys.current[actionId];
      setAmountDrafts((current) => ({ ...current, [settlement.id]: '' }));
      showToast({ message: `سُجل الاستلام الفعلي للدفعة ${settlement.reference}`, type: 'success' });
      refresh();
    } catch (error) {
      console.error('BranchSettlementsPage.receiveAtBranch: failed to record receipt', { settlementId: settlement.id, status: error?.status, message: error?.message });
      setActionErrors((current) => ({ ...current, [actionId]: error?.status === 422 || error?.status === 409
        ? 'تحقق من المبلغ المتبقي في الدفعة ثم حدّث القائمة.'
        : 'تعذّر تسجيل الاستلام. أعد المحاولة، وسيبقى رقم العملية ثابتاً.' }));
    } finally {
      setBusyAction('');
    }
  }

  function clearActionError(actionId) {
    setActionErrors((current) => {
      if (!current[actionId]) return current;
      const next = { ...current };
      delete next[actionId];
      return next;
    });
  }

  const branches = data?.branches ?? [];
  const settlements = data?.settlements ?? [];
  const hasData = data !== null && data !== undefined;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerMark} aria-hidden="true"><WalletCards size={24} /></div>
        <div>
          <h1>تسديد مستحقات الفروع</h1>
          <p>{isOnlineManager ? 'أرسل من المستحق المتاح، وتابع ما وصل إلى كل فرع فعلياً.' : 'عدّ النقد عند وصوله وسجّل المبلغ الذي استلمته فعلياً في هذا الفرع.'}</p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={refresh} disabled={isLoading}>تحديث القائمة</Button>
      </header>

      {loadError ? <div className={styles.error} role="alert"><AlertTriangle size={18} /><span>تعذّر تحميل تسويات الفروع.</span><Button size="sm" variant="outline" onClick={refresh}>إعادة المحاولة</Button></div> : null}
      {isLoading && !data ? <p className={styles.loading} role="status">جارٍ تحميل تسويات الفروع...</p> : null}

      {hasData ? (isOnlineManager ? (
        <>
          <section className={styles.section} aria-labelledby="settlement-branches-heading">
            <div className={styles.sectionHeader}>
              <div><h2 id="settlement-branches-heading">المبالغ المتاحة حسب الفرع</h2><p>المبلغ بالطريق أو قيد التحقق يبقى محجوزاً حتى استلامه أو حسمه.</p></div>
            </div>
            {branches.length ? (
              <div className={styles.branchList}>
                {branches.map((branch) => (
                  <article className={styles.branch} key={branch.id}>
                    <header><h3><bdi>{branch.name}</bdi></h3><span>متاح للإرسال <strong>{formatCurrency(branch.available_amount)}</strong></span></header>
                    <dl className={styles.branchFacts}>
                      <div><dt>مستحق الفرع</dt><dd>{formatCurrency(branchDueAmount(branch))}</dd></div>
                      <div><dt>بالطريق</dt><dd>{formatCurrency(branch.in_transit_amount)}</dd></div>
                      <div><dt>فرق قيد التحقق</dt><dd>{formatCurrency(branch.shortage_amount)}</dd></div>
                    </dl>
                    <form className={styles.actionForm} onSubmit={(event) => sendToBranch(event, branch)}>
                      <label htmlFor={`send-amount-${branch.id}`}>مبلغ الإرسال</label>
                      <div>
                        <input
                          id={`send-amount-${branch.id}`}
                          aria-label={`مبلغ الإرسال إلى ${branch.name}`}
                          aria-describedby={actionErrors[`send:${branch.id}`] ? `send-error-${branch.id}` : undefined}
                          type="number"
                          min="0.01"
                          max={branch.available_amount}
                          step="0.01"
                          value={amountDrafts[branch.id] ?? ''}
                          onChange={(event) => {
                            delete actionKeys.current[`send:${branch.id}`];
                            setAmountDrafts((current) => ({ ...current, [branch.id]: event.target.value }));
                            clearActionError(`send:${branch.id}`);
                          }}
                          disabled={Number(branch.available_amount) <= 0 || busyAction === `send:${branch.id}`}
                          required
                        />
                        <Button type="submit" icon={Send} loading={busyAction === `send:${branch.id}`} disabled={Number(branch.available_amount) <= 0}>
                          إرسال الدفعة
                        </Button>
                      </div>
                      {actionErrors[`send:${branch.id}`] ? <p id={`send-error-${branch.id}`} className={styles.error} role="alert"><AlertTriangle size={18} />{actionErrors[`send:${branch.id}`]}</p> : null}
                    </form>
                  </article>
                ))}
              </div>
            ) : isLoading ? null : <EmptyState icon={WalletCards} title="لا توجد فروع نشطة" description="ستظهر الفروع النشطة هنا عندما يكون لها مستحق قابل للتسوية." />}
          </section>
          <section className={styles.section} aria-labelledby="sent-settlements-heading">
            <div className={styles.sectionHeader}><div><h2 id="sent-settlements-heading">سجل الدفعات</h2><p>تظهر الدفعات الجزئية والمتابعة المفتوحة لكل فرع.</p></div></div>
            <SettlementHistory settlements={settlements} />
          </section>
        </>
      ) : (
        <>
          <section className={styles.section} aria-labelledby="branch-balance-heading">
            <div className={styles.sectionHeader}><div><h2 id="branch-balance-heading">مستحق الفرع</h2><p><bdi>{data?.branch?.name}</bdi></p></div></div>
            <SummaryFacts summary={data?.summary} />
          </section>
          <section className={styles.section} aria-labelledby="incoming-settlements-heading">
            <div className={styles.sectionHeader}><div><h2 id="incoming-settlements-heading">الدفعات الواردة</h2><p>أدخل ما استلمته بعد العد؛ يمكن تسجيل دفعة لاحقة على التسوية نفسها.</p></div></div>
            {settlements.length ? (
              <div className={styles.branchList}>
                {settlements.map((settlement) => (
                  <article id={`dashboard-settlement-${settlement.id}`} tabIndex={-1} className={styles.branch} key={settlement.id} data-status={settlement.status}>
                    <header><h3><bdi dir="ltr">{settlement.reference}</bdi></h3><span className={styles.status} data-status={settlement.status}>{STATUS_LABELS[settlement.status] || settlement.status}</span></header>
                    <dl className={styles.branchFacts}>
                      <div><dt>أُرسل</dt><dd>{formatCurrency(settlement.sent_amount)}</dd></div>
                      <div><dt>وصل سابقاً</dt><dd>{formatCurrency(settlement.received_amount)}</dd></div>
                      <div><dt>متبقٍ على الدفعة</dt><dd>{formatCurrency(settlement.outstanding_amount)}</dd></div>
                    </dl>
                    {['in_transit', 'shortage'].includes(settlement.status) ? (
                      <form className={styles.actionForm} onSubmit={(event) => receiveAtBranch(event, settlement)}>
                        <label htmlFor={`receipt-amount-${settlement.id}`}>المبلغ المعدود والمستلم الآن</label>
                        <div>
                          <input
                            id={`receipt-amount-${settlement.id}`}
                            aria-label={`المبلغ المعدود للدفعة ${settlement.reference}`}
                            aria-describedby={actionErrors[`receipt:${settlement.id}`] ? `receipt-error-${settlement.id}` : undefined}
                            type="number"
                            min="0"
                            max={settlement.outstanding_amount}
                            step="0.01"
                            value={amountDrafts[settlement.id] ?? ''}
                            onChange={(event) => {
                              delete actionKeys.current[`receipt:${settlement.id}`];
                              setAmountDrafts((current) => ({ ...current, [settlement.id]: event.target.value }));
                              clearActionError(`receipt:${settlement.id}`);
                            }}
                            disabled={busyAction === `receipt:${settlement.id}`}
                            required
                          />
                          <Button type="submit" icon={Check} loading={busyAction === `receipt:${settlement.id}`}>تأكيد الاستلام الفعلي</Button>
                        </div>
                        {actionErrors[`receipt:${settlement.id}`] ? <p id={`receipt-error-${settlement.id}`} className={styles.error} role="alert"><AlertTriangle size={18} />{actionErrors[`receipt:${settlement.id}`]}</p> : null}
                        <small>سيُسجل الاستلام باسم <bdi>{user?.fullName || 'المستخدم الحالي'}</bdi> وفي <bdi>{data?.branch?.name}</bdi>.</small>
                      </form>
                    ) : null}
                    <SettlementEvents settlement={settlement} />
                  </article>
                ))}
              </div>
            ) : isLoading ? null : <EmptyState icon={WalletCards} title="لا توجد دفعات واردة" description="ستظهر هنا الدفعات التي يرسلها مدير الأونلاين إلى الفرع." />}
          </section>
        </>
      )) : null}
    </div>
  );
}
