import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, WalletCards } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { describeApiError, fetchBranchSettlements, receiveBranchSettlement, releaseBranchSettlementShortfall } from '../../api/adminApi.js';
import { formatCurrency, formatDate } from '../../utils/formatters.js';
import { branchDueAmount } from '../../../../shared/reports/receivablesModel.js';
import { focusDashboardRecord } from '../../utils/dashboardNavigation.js';
import styles from './BranchSettlements.module.css';

const STATUS_LABELS = {
  in_transit: 'بالطريق',
  shortage: 'فرق قيد التحقق',
  received: 'مكتمل الاستلام',
  resolved: 'حُسم النقص',
};

function makeKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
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
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [actionErrors, setActionErrors] = useState({});
  const [amountDrafts, setAmountDrafts] = useState({});
  const [reasonDrafts, setReasonDrafts] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const [revision, setRevision] = useState(0);
  const actionKeys = useRef({});

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    fetchBranchSettlements({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('AdminBranchSettlementsPage: failed to load settlements', { status: error?.status, message: error?.message });
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!isLoading && data && navigationOptions.settlementId) {
      focusDashboardRecord(`dashboard-settlement-${navigationOptions.settlementId}`);
    }
  }, [data, isLoading, navigationOptions.settlementId]);

  function refresh() {
    setIsLoading(true);
    setRevision((value) => value + 1);
  }

  async function receive(settlement) {
    const actionId = `receipt:${settlement.id}`;
    setBusyAction(actionId);
    clearActionError(actionId);
    if (!actionKeys.current[actionId]) actionKeys.current[actionId] = makeKey();
    try {
      await receiveBranchSettlement(settlement.id, {
        amount: amountDrafts[actionId],
        idempotency_key: actionKeys.current[actionId],
      });
      delete actionKeys.current[actionId];
      setAmountDrafts((current) => ({ ...current, [actionId]: '' }));
      showToast({ message: `سُجل استلام ${settlement.reference}`, type: 'success' });
      refresh();
    } catch (error) {
      console.error('AdminBranchSettlementsPage.receive: failed to record receipt', { settlementId: settlement.id, status: error?.status, message: error?.message });
      setActionErrors((current) => ({ ...current, [actionId]: error?.status === 409 || error?.status === 422
        ? 'تحقق من المبلغ المتبقي ثم حدّث القائمة.'
        : describeApiError(error, 'تعذّر تسجيل الاستلام، أعد المحاولة.') }));
    } finally {
      setBusyAction('');
    }
  }

  async function release(settlement) {
    const actionId = `release:${settlement.id}`;
    setBusyAction(actionId);
    clearActionError(actionId);
    if (!actionKeys.current[actionId]) actionKeys.current[actionId] = makeKey();
    try {
      await releaseBranchSettlementShortfall(settlement.id, {
        amount: amountDrafts[actionId],
        reason: (reasonDrafts[settlement.id] || '').trim(),
        idempotency_key: actionKeys.current[actionId],
      });
      delete actionKeys.current[actionId];
      setAmountDrafts((current) => ({ ...current, [actionId]: '' }));
      setReasonDrafts((current) => ({ ...current, [settlement.id]: '' }));
      showToast({ message: `حُسم فرق الدفعة ${settlement.reference}`, type: 'success' });
      refresh();
    } catch (error) {
      console.error('AdminBranchSettlementsPage.release: failed to document shortfall', { settlementId: settlement.id, status: error?.status, message: error?.message });
      setActionErrors((current) => ({ ...current, [actionId]: error?.status === 409 || error?.status === 422
        ? 'راجع المبلغ المتبقي وسبب الحسم ثم حدّث القائمة.'
        : describeApiError(error, 'تعذّر توثيق فرق الدفعة، أعد المحاولة.') }));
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
        <div><h1>متابعة تسويات الفروع</h1><p>راجع الفروقات، سجّل النقد الذي استلمته، أو وثّق قرار تحرير فرق لن يصل.</p></div>
        <Button variant="outline" icon={RefreshCw} onClick={refresh} disabled={isLoading}>تحديث القائمة</Button>
      </header>

      {loadError ? <div className={styles.error} role="alert"><span>{describeApiError(loadError, 'تعذّر تحميل التسويات.')}</span><Button size="sm" variant="outline" onClick={refresh}>إعادة المحاولة</Button></div> : null}
      {isLoading && !data ? <p className={styles.loading} role="status">جارٍ تحميل تسويات الفروع...</p> : null}

      {hasData ? <section className={styles.section} aria-labelledby="branch-settlement-balances-heading">
        <div className={styles.sectionHeader}><div><h2 id="branch-settlement-balances-heading">أرصدة الفروع</h2><p>المتاح يستبعد الدفعات بالطريق والفروقات التي لم تُحسم.</p></div></div>
        {branches.length ? (
          <div className={styles.branchList}>
            {branches.map((branch) => (
              <article className={styles.branch} key={branch.id}>
                <h3><bdi>{branch.name}</bdi></h3>
                <dl>
                  <div><dt>مستحق الفرع</dt><dd>{formatCurrency(branchDueAmount(branch))}</dd></div>
                  <div><dt>بالطريق</dt><dd>{formatCurrency(branch.in_transit_amount)}</dd></div>
                  <div><dt>فرق قيد التحقق</dt><dd>{formatCurrency(branch.shortage_amount)}</dd></div>
                  <div><dt>متاح للإرسال</dt><dd>{formatCurrency(branch.available_amount)}</dd></div>
                </dl>
              </article>
            ))}
          </div>
        ) : <EmptyState icon={WalletCards} title="لا توجد فروع" description="تظهر الأرصدة هنا عند وجود فروع فعلية." />}
      </section> : null}

      {hasData ? <section className={styles.section} aria-labelledby="branch-settlement-review-heading">
        <div className={styles.sectionHeader}><div><h2 id="branch-settlement-review-heading">الدفعات والمتابعة</h2><p>يُضاف إلى خزينة الفرع ما وصل فعلياً، وتبقى الفروقات المفتوحة محجوزة.</p></div><span>{settlements.length} دفعة</span></div>
        {settlements.length ? (
          <div className={styles.settlementList}>
            {settlements.map((settlement) => (
              <article id={`dashboard-settlement-${settlement.id}`} tabIndex={-1} className={styles.settlement} key={settlement.id} data-status={settlement.status}>
                <header>
                  <div><h3><bdi dir="ltr">{settlement.reference}</bdi> · <bdi>{settlement.branch?.name}</bdi></h3><p>أرسلها <bdi>{settlement.sent_by}</bdi> في {formatDate(settlement.sent_at)}</p></div>
                  <span className={styles.status} data-status={settlement.status}>{STATUS_LABELS[settlement.status] || settlement.status}</span>
                </header>
                <dl className={styles.settlementFacts}>
                  <div><dt>أُرسل</dt><dd>{formatCurrency(settlement.sent_amount)}</dd></div>
                  <div><dt>وصل فعلياً</dt><dd>{formatCurrency(settlement.received_amount)}</dd></div>
                  <div><dt>فرق غير محسوم</dt><dd>{formatCurrency(settlement.outstanding_amount)}</dd></div>
                </dl>
                {['in_transit', 'shortage'].includes(settlement.status) ? (
                  <form className={styles.actionForm} onSubmit={(event) => { event.preventDefault(); receive(settlement); }}>
                    <label htmlFor={`admin-receipt-${settlement.id}`}>استلام نقد فعلي</label>
                    <div>
                      <input id={`admin-receipt-${settlement.id}`} aria-label={`المبلغ المستلم للدفعة ${settlement.reference}`} aria-describedby={actionErrors[`receipt:${settlement.id}`] ? `receipt-error-${settlement.id}` : undefined} type="number" min="0" max={settlement.outstanding_amount} step="0.01" value={amountDrafts[`receipt:${settlement.id}`] ?? ''} onChange={(event) => { delete actionKeys.current[`receipt:${settlement.id}`]; setAmountDrafts((current) => ({ ...current, [`receipt:${settlement.id}`]: event.target.value })); clearActionError(`receipt:${settlement.id}`); }} disabled={busyAction === `receipt:${settlement.id}`} required />
                      <Button type="submit" icon={Check} loading={busyAction === `receipt:${settlement.id}`}>تأكيد الاستلام</Button>
                    </div>
                    {actionErrors[`receipt:${settlement.id}`] ? <p id={`receipt-error-${settlement.id}`} className={styles.error} role="alert"><AlertTriangle size={18} />{actionErrors[`receipt:${settlement.id}`]}</p> : null}
                    <small>سيُسجل الاستلام باسمك وفي <bdi>{settlement.branch?.name}</bdi>.</small>
                  </form>
                ) : null}
                {settlement.status === 'shortage' ? (
                  <form className={styles.actionForm} onSubmit={(event) => { event.preventDefault(); release(settlement); }}>
                    <label htmlFor={`release-amount-${settlement.id}`}>المبلغ الذي لن يصل</label>
                    <div>
                      <input id={`release-amount-${settlement.id}`} aria-label={`مبلغ الفرق المحرر للدفعة ${settlement.reference}`} aria-describedby={actionErrors[`release:${settlement.id}`] ? `release-error-${settlement.id}` : undefined} type="number" min="0.01" max={settlement.outstanding_amount} step="0.01" value={amountDrafts[`release:${settlement.id}`] ?? ''} onChange={(event) => { delete actionKeys.current[`release:${settlement.id}`]; setAmountDrafts((current) => ({ ...current, [`release:${settlement.id}`]: event.target.value })); clearActionError(`release:${settlement.id}`); }} disabled={busyAction === `release:${settlement.id}`} required />
                      <Button type="submit" variant="outline" loading={busyAction === `release:${settlement.id}`}>تحرير المبلغ لدفعة جديدة</Button>
                    </div>
                    <label htmlFor={`release-reason-${settlement.id}`}>سبب الحسم الموثق</label>
                    <textarea dir="auto" id={`release-reason-${settlement.id}`} aria-describedby={actionErrors[`release:${settlement.id}`] ? `release-error-${settlement.id}` : undefined} value={reasonDrafts[settlement.id] ?? ''} onChange={(event) => { delete actionKeys.current[`release:${settlement.id}`]; setReasonDrafts((current) => ({ ...current, [settlement.id]: event.target.value })); clearActionError(`release:${settlement.id}`); }} maxLength={1000} rows={2} required />
                    {actionErrors[`release:${settlement.id}`] ? <p id={`release-error-${settlement.id}`} className={styles.error} role="alert"><AlertTriangle size={18} />{actionErrors[`release:${settlement.id}`]}</p> : null}
                  </form>
                ) : null}
                <SettlementEvents settlement={settlement} />
              </article>
            ))}
          </div>
        ) : <EmptyState icon={WalletCards} title="لا توجد دفعات" description="ستظهر هنا دفعات التسوية المرسلة إلى الفروع." />}
      </section> : null}
    </div>
  );
}
