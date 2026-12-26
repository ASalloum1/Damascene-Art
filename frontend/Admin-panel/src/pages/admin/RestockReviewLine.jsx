// Ported from RestockLineRow in the approved #86 prototype (commit 24c50983), wired to the review API.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeftRight, BarChart3, CircleAlert, CircleCheck, Clock, RotateCcw, XCircle } from 'lucide-react';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import ProductLoadFailure from '../../../../shared/ProductLoadFailure.jsx';
import RestockLineSummary, { lineStatusClass } from '../../../../shared/RestockLineSummary.jsx';
import { isLineOpen, qtyText } from '../../../../shared/productRequestLabels.js';
import { comparisonLocations } from '../../../../shared/restockLineLocations.mjs';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { UnsavedChangesContext } from '../../../../shared/unsavedChanges.js';
import styles from '../../../../shared/restockLine.module.css';
import look from '../../../../shared/tabLook.module.css';
import {
  allocateRestockLine,
  describeApiError,
  fetchRestockComparison,
  updateRestockLine,
} from '../../api/adminApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';

const PERIODS = [7, 30, 90];
const PERIOD_LABELS = {
  ar: { 7: 'آخر 7 أيام', 30: 'آخر 30 يوماً', 90: 'آخر 90 يوماً' },
  en: { 7: 'Last 7d', 30: 'Last 30d', 90: 'Last 90d' },
};

function idempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `restock-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function RestockReviewLine({ line, requestNumber, requesterName, english, onReload, onFeedback }) {
  const [panel, setPanel] = useState(null);
  const [period, setPeriod] = useState(30);
  const [comparison, setComparison] = useState(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState(null);
  const [comparisonAttempt, setComparisonAttempt] = useState(0);
  const [sourceId, setSourceId] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [suggestedQuantity, setSuggestedQuantity] = useState('');
  const [allocationKey, setAllocationKey] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [transferError, setTransferError] = useState('');
  const [actionError, setActionError] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const decisionKeys = useRef({});
  const transferErrorId = useId();
  const transferForm = useRef(null);
  const lang = english ? 'en' : 'ar';
  const open = isLineOpen(line);
  const canClose = line.quantity == null || (line.remaining_quantity ?? 0) > 0;
  const canCompleteEstimate = line.quantity == null && line.status === 'partially_fulfilled';
  const hasTransfers = (line.transferred_quantity ?? 0) > 0;
  const name = line.product?.name || (english ? 'Product card' : 'بطاقة منتج');
  const source = comparison?.locations?.find((location) => location.id === sourceId);
  const quantityTyped = Boolean(source) && quantity !== suggestedQuantity;
  const guard = useContext(UnsavedChangesContext);

  // The panels of one line replace each other, with the reason or the quantity typed in them.
  async function afterAsking(action) {
    if ((closeReason || quantityTyped) && !await guard.confirmDiscard()) return;
    action();
  }

  useEffect(() => {
    if (panel !== 'compare') return undefined;
    const controller = new AbortController();
    setComparisonLoading(true);
    setComparisonError(null);
    fetchRestockComparison(line.id, period, { signal: controller.signal })
      .then((result) => setComparison(result?.comparison ?? null))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('RestockReviewLine.loadComparison: comparison failed', { lineId: line.id, days: period, status: error?.status });
        // The rows of another period would stand under this period's heading.
        setComparison(null);
        setComparisonError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setComparisonLoading(false);
      });
    return () => controller.abort();
  }, [comparisonAttempt, line.id, panel, period]);

  function clearTransfer() {
    setSourceId(null);
    setQuantity('');
    setAllocationKey('');
    setTransferError('');
  }

  function togglePanel(nextPanel) {
    setActionError('');
    const next = panel === nextPanel ? null : nextPanel;
    setPanel(next);
    if (next !== 'compare') clearTransfer();
    if (next !== 'close') setCloseReason('');
  }

  function startTransfer(location) {
    const available = location.available_quantity;
    const suggested = String(Math.max(1, line.remaining_quantity == null
      ? Math.min(Math.max(1, Math.floor(available / 2)), available)
      : Math.min(line.remaining_quantity, available)));
    setSourceId(location.id);
    setQuantity(suggested);
    setSuggestedQuantity(suggested);
    setAllocationKey('');
    setTransferError('');
  }

  // Mirrors the server limit: only the source's available stock caps a transfer.
  function quantityProblem(value) {
    if (!Number.isInteger(value) || value < 1) return english ? 'Enter a whole number of at least 1 unit.' : 'أدخل عدداً صحيحاً لا يقل عن 1 قطعة.';
    const available = source.available_quantity;
    if (value > available) {
      if (available === 0) return english ? <>No units currently available for allocation at <bdi>{storeDisplayName(source, english)}</bdi>.</> : <>لا توجد قطع متاحة للتخصيص حالياً في <bdi>{storeDisplayName(source, english)}</bdi>.</>;
      return english ? <>Only {qtyText(available, true)} available at <bdi>{storeDisplayName(source, english)}</bdi>. Enter {available} or less.</> : <>المتاح في <bdi>{storeDisplayName(source, english)}</bdi> هو {qtyText(available, false)} فقط. أدخل {available} أو أقل.</>;
    }
    return '';
  }

  // Sending more than the line still needs is the reviewer's call, so it warns instead of blocking.
  const requested = Number(String(quantity).trim());
  const isOverShip = line.remaining_quantity != null && Number.isInteger(requested) && requested > line.remaining_quantity;

  async function submitTransfer(event) {
    event.preventDefault();
    if (!source) return;
    const value = Number(String(quantity).trim());
    // An unknown result is retried with the same key and quantity, whatever the balance now says.
    const problem = allocationKey ? '' : quantityProblem(value);
    setTransferError(problem);
    if (problem) {
      focusFirstInvalid(transferForm);
      return;
    }

    const key = allocationKey || idempotencyKey();
    setAllocationKey(key);
    setBusyAction('allocate');
    setActionError('');
    try {
      const result = await allocateRestockLine(line.id, { source_store_id: source.id, quantity: value, idempotency_key: key });
      const reference = result?.allocation?.transfer?.reference ?? '';
      onFeedback({
        title: english ? <>Transfer Created (<bdi dir="ltr">{reference}</bdi>)</> : <>تم إنشاء التحويل (<bdi dir="ltr">{reference}</bdi>)</>,
        message: english
          ? <>Transfer <bdi dir="ltr">{reference}</bdi> created for <bdi>{name}</bdi> ({qtyText(value, true)} from <bdi>{storeDisplayName(source, english)}</bdi> to <bdi>{requesterName}</bdi>).</>
          : <>تم إنشاء التحويل <bdi dir="ltr">{reference}</bdi> للمنتج «<bdi>{name}</bdi>» ({qtyText(value, false)} من <bdi>{storeDisplayName(source, english)}</bdi> إلى <bdi>{requesterName}</bdi>).</>,
        showTransfers: true,
      });
      clearTransfer();
      setPanel(null);
      onReload();
    } catch (error) {
      console.error('RestockReviewLine.submitTransfer: allocation failed', { lineId: line.id, sourceId: source.id, status: error?.status });
      setTransferError(describeApiError(error, english ? 'Transfer could not be created. Retry this same quantity or refresh the comparison.' : 'تعذّر إنشاء التحويل. أعد المحاولة بالكمية نفسها أو حدّث المقارنة.'));
      if (error?.status) {
        setAllocationKey('');
        onReload();
      }
    } finally {
      setBusyAction('');
    }
  }

  function decisionFeedback(action) {
    if (action === 'complete') {
      return {
        title: english ? 'Line Marked Fulfilled' : 'تم تأكيد اكتمال التلبية',
        message: english
          ? <><bdi>{name}</bdi> marked as fulfilled ({qtyText(line.transferred_quantity, true)} allocated).</>
          : <>تم تأكيد اكتمال تلبية «<bdi>{name}</bdi>» (المحوّل: {qtyText(line.transferred_quantity, false)}).</>,
      };
    }
    if (action === 'reopen') {
      const next = hasTransfers
        ? (english ? 'Partially Fulfilled (Open)' : 'تلبية جزئية (مفتوح)')
        : (english ? 'Pending Action' : 'بانتظار المعالجة');
      return {
        title: english ? 'Reverted to Pending' : 'تمت الإعادة لبانتظار المعالجة',
        message: english ? <><bdi>{name}</bdi> reverted to {next}.</> : <>تمت إعادة «<bdi>{name}</bdi>» إلى حالة «{next}».</>,
      };
    }
    if (action === 'awaiting-purchase') {
      return {
        title: english ? 'Marked Awaiting Purchase' : 'تم التحديث إلى بانتظار الشراء',
        message: english ? <><bdi>{name}</bdi> marked as Awaiting Purchase.</> : <>تم تحديث حالة «<bdi>{name}</bdi>» إلى بانتظار الشراء.</>,
      };
    }
    return {
      title: english ? 'Restock Line Closed' : 'تم إغلاق البند',
      message: english
        ? <><bdi>{name}</bdi> closed ({hasTransfers ? 'remaining quantity closed' : 'closed unfulfilled'}).</>
        : <>تم إغلاق البند «<bdi>{name}</bdi>» ({hasTransfers ? 'إغلاق المتبقي' : 'إغلاق دون تلبية'}).</>,
    };
  }

  async function runLineAction(action, reason = null) {
    const keyId = `${action}:${reason || ''}`;
    const key = decisionKeys.current[keyId] || idempotencyKey();
    decisionKeys.current[keyId] = key;
    setBusyAction(action);
    setActionError('');
    try {
      await updateRestockLine(line.id, action, { idempotency_key: key, ...(reason ? { reason } : {}) });
      delete decisionKeys.current[keyId];
      onFeedback(decisionFeedback(action));
      setPanel(null);
      clearTransfer();
      setCloseReason('');
      onReload();
    } catch (error) {
      console.error('RestockReviewLine.runLineAction: decision failed', { lineId: line.id, action, status: error?.status });
      setActionError(describeApiError(error, english ? 'The request line could not be updated.' : 'تعذّر تحديث بند الطلب.'));
      if (error?.status) {
        delete decisionKeys.current[keyId];
        onReload();
      }
    } finally {
      setBusyAction('');
    }
  }

  const busy = Boolean(busyAction);

  return (
    <RestockLineSummary line={line} english={english} imageSrc={resolveImageUrl(line.product?.image)}>
      {open ? (
        <div className={styles.restockActions}>
          <button type="button" className={styles.restockBtnPrimary} aria-expanded={panel === 'compare'} onClick={() => afterAsking(() => togglePanel('compare'))}>
            <BarChart3 size={15} aria-hidden="true" />
            {panel === 'compare' ? (english ? 'Hide Branch Comparison' : 'إخفاء مقارنة الفروع') : (english ? 'Compare Branches' : 'مقارنة الفروع')}
          </button>
          {canCompleteEstimate ? (
            <button type="button" className={styles.restockBtn} disabled={busy} onClick={() => afterAsking(() => runLineAction('complete'))}>
              <CircleCheck size={15} aria-hidden="true" />{english ? 'Mark Fulfilled' : 'تأكيد اكتمال التلبية'}
            </button>
          ) : null}
          {line.status === 'awaiting_purchase' ? (
            <button type="button" className={styles.restockBtn} disabled={busy} onClick={() => afterAsking(() => runLineAction('reopen'))}>
              <RotateCcw size={15} aria-hidden="true" />{english ? 'Revert to Pending' : 'إعادة لبانتظار المعالجة'}
            </button>
          ) : (
            <button type="button" className={styles.restockBtn} disabled={busy} onClick={() => afterAsking(() => runLineAction('awaiting-purchase'))}>
              <Clock size={15} aria-hidden="true" />{english ? 'Awaiting Purchase' : 'بانتظار الشراء'}
            </button>
          )}
          {canClose ? (
            <button type="button" className={styles.restockBtnDanger} aria-expanded={panel === 'close'} onClick={() => afterAsking(() => togglePanel('close'))}>
              <XCircle size={15} aria-hidden="true" />
              {hasTransfers ? (english ? 'Close Remainder' : 'إغلاق المتبقي') : (english ? 'Close Unfulfilled' : 'إغلاق دون تلبية')}
            </button>
          ) : null}
        </div>
      ) : null}

      {open && panel === 'compare' ? (
        <section className={styles.comparePanel} aria-label={english ? 'Branch comparison' : 'مقارنة الفروع'}>
          <div className={styles.compareTop}>
            <strong>{english ? <>Compare Branches: <bdi>{name}</bdi></> : <>مقارنة الفروع: <bdi>{name}</bdi></>}</strong>
            <div className={styles.pillGroup} role="group" aria-label={english ? 'Sales period' : 'فترة المبيعات'}>
              {PERIODS.map((days) => (
                <button key={days} type="button" className={look.chip} aria-pressed={period === days} onClick={() => afterAsking(() => { setPeriod(days); clearTransfer(); })}>{PERIOD_LABELS[lang][days]}</button>
              ))}
            </div>
          </div>
          {comparisonLoading ? <p className={styles.noSurplusText} role="status">{english ? 'Loading comparison…' : 'جارٍ تحميل المقارنة…'}</p> : null}
          {comparisonError ? (
            <ProductLoadFailure inPanel compact title={english ? 'Could not load the branch comparison' : 'تعذّر تحميل مقارنة الفروع'} error={comparisonError}
              onRetry={() => setComparisonAttempt((attempt) => attempt + 1)} english={english} />
          ) : null}
          {comparison && !comparisonLoading ? (
            <table className={styles.compareTable} data-num="2 3">
              <thead><tr>
                <th scope="col">{english ? 'Location' : 'الموقع'}</th>
                <th scope="col">{english ? 'Available Now' : 'الرصيد المتاح حالياً'}</th>
                <th scope="col">{english ? `Sold (${PERIOD_LABELS.en[period]})` : `المبيعات (${PERIOD_LABELS.ar[period]})`}</th>
                <th scope="col">{english ? 'Action' : 'إجراء'}</th>
              </tr></thead>
              <tbody>
                {comparisonLocations(comparison.locations).map((location) => (
                  <tr key={location.id} className={location.is_recommended ? styles.compareBest : undefined}>
                    <th scope="row">
                      <strong><bdi>{storeDisplayName(location, english)}</bdi></strong>
                      {location.is_requester ? <span className={`${styles.statusPill} ${styles.compareTag}`}>{english ? 'Requester' : 'الفرع الطالب'}</span> : null}
                      {location.is_recommended ? <span className={`${lineStatusClass('fulfilled')} ${styles.compareTag}`}>{english ? 'Best Surplus' : 'أنسب مصدر'}</span> : null}
                    </th>
                    <td><strong>{location.available_quantity}</strong></td>
                    <td>{location.sales_quantity}</td>
                    <td>
                      {location.is_requester ? '—' : location.available_quantity > 0 ? (
                        <button type="button" className={location.is_recommended ? styles.restockBtnPrimary : styles.compareActionBtn} disabled={busy || Boolean(allocationKey)} onClick={() => startTransfer(location)}>
                          <ArrowLeftRight size={13} aria-hidden="true" />{english ? 'Transfer from here' : 'تحويل من هذا الفرع'}
                        </button>
                      ) : <span className={styles.noSurplusText}>{english ? 'No surplus' : 'لا يوجد فائض'}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}

          {source ? (
            <form ref={transferForm} className={styles.inlinePanelForm} data-edited={quantityTyped} onSubmit={submitTransfer} noValidate>
              <strong>{english ? `Confirm Transfer for ${requestNumber}` : `تأكيد تحويل مرتبط بالطلب ${requestNumber}`}</strong>
              <div className={styles.inlineFormRow}>
                <span>{english ? 'From' : 'من'}: <strong><bdi>{storeDisplayName(source, english)}</bdi></strong></span>
                <span>{english ? 'To' : 'إلى'}: <strong><bdi>{requesterName}</bdi></strong></span>
                <label className={styles.inlineQtyLabel}>
                  {english ? 'Qty' : 'الكمية'}:
                  <input
                    type="number"
                    min={1}
                    max={source.available_quantity || 1}
                    inputMode="numeric"
                    required
                    value={quantity}
                    disabled={busy || Boolean(allocationKey)}
                    aria-invalid={Boolean(transferError)}
                    aria-describedby={transferError ? transferErrorId : undefined}
                    onChange={(event) => { setQuantity(event.target.value); setTransferError(''); }}
                    className={`${styles.inlineQtyInput} ${transferError ? styles.inlineQtyInputError : ''}`}
                  />
                </label>
                <button type="submit" className={styles.restockBtnPrimary} disabled={busy}>
                  {english ? 'Confirm & Notify Sender' : 'تأكيد وإشعار المرسل'}
                </button>
                <button type="button" className={styles.inlineFormBtn} disabled={busy || Boolean(allocationKey)} onClick={() => afterAsking(clearTransfer)}>
                  {english ? 'Cancel' : 'إلغاء'}
                </button>
              </div>
              {isOverShip && !transferError ? (
                <p role="note" className={`${styles.statusWarning} ${styles.overShipNote}`}>
                  <CircleAlert size={15} aria-hidden="true" />
                  <span>
                    {english
                      ? `Heads up: the quantity entered (${qtyText(requested, true)}) exceeds the remaining requested quantity (${qtyText(line.remaining_quantity, true)}). You can still confirm if you intend to send extra.`
                      : `تنبيه: الكمية المدخلة (${qtyText(requested, false)}) تتجاوز المتبقي المطلوب (${qtyText(line.remaining_quantity, false)}). يمكنك المتابعة إذا كنت تقصد إرسال كمية إضافية.`}
                  </span>
                </p>
              ) : null}
              {transferError ? <p id={transferErrorId} role="alert" className={styles.transferError}><CircleAlert size={15} aria-hidden="true" /><span>{transferError}</span></p> : null}
              {allocationKey && !busy ? <small className={styles.inlineFormHint}>{english ? 'This transfer has an unknown result. Retry the same quantity to safely confirm it.' : 'نتيجة هذا التحويل غير مؤكدة. أعد المحاولة بالكمية نفسها لتأكيده بأمان.'}</small> : null}
              <small className={styles.inlineFormHint}>
                {english
                  ? 'Sender receives a prep notification immediately; track shipment & receipt in Transfers.'
                  : 'يصل إشعار التجهيز فوراً للفرع المرسل، وتُتابع الشحنة وتأكيد الاستلام في تبويب «التحويلات».'}
              </small>
            </form>
          ) : null}
        </section>
      ) : null}

      {open && panel === 'close' ? (
        <form className={styles.inlinePanelForm} data-edited={Boolean(closeReason)} noValidate onSubmit={(event) => { event.preventDefault(); runLineAction('close', closeReason.trim()); }}>
          <strong>{hasTransfers ? (english ? 'Close Remaining Quantity' : 'إغلاق المتبقي من البند') : (english ? 'Close Item Unfulfilled' : 'إغلاق البند دون تلبية')}</strong>
          <label className={styles.closeReasonField}>
            {english ? 'Close reason (optional, can be left blank)' : 'سبب الإغلاق (اختياري، يمكن تركه فارغاً)'}
            <input
              dir="auto"
              type="text"
              maxLength={2000}
              value={closeReason}
              disabled={busy}
              onChange={(event) => setCloseReason(event.target.value)}
              placeholder={english ? 'e.g. Temporarily out of production or supplier unavailable' : 'مثال: تعذّر التوريد أو توقف إنتاج المنتج مؤقتاً'}
            />
          </label>
          <div className={styles.restockActions}>
            <button type="submit" className={styles.restockBtnDanger} disabled={busy}>{english ? 'Confirm Close' : 'تأكيد الإغلاق'}</button>
            <button type="button" disabled={busy} onClick={() => afterAsking(() => togglePanel('close'))}>{english ? 'Cancel' : 'إلغاء'}</button>
          </div>
        </form>
      ) : null}

      {actionError ? <p className={styles.transferError} role="alert"><CircleAlert size={15} aria-hidden="true" /><span>{actionError}</span></p> : null}
    </RestockLineSummary>
  );
}
