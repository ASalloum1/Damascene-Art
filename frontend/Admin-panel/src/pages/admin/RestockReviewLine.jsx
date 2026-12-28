// One product of a refill request as the stores manager decides about it (#86, #404): who has it, what they sold, and
// from where it goes.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeftRight, CircleAlert, CircleCheck, Clock, RotateCcw, XCircle } from 'lucide-react';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import ProductLoadFailure from '../../../../shared/ProductLoadFailure.jsx';
import RestockLineSummary from '../../../../shared/RestockLineSummary.jsx';
import { isLineOpen, qtyText } from '../../../../shared/productRequestLabels.js';
import { comparisonLocations } from '../../../../shared/restockLineLocations.mjs';
import { lineState } from '../../../../shared/requestModel.mjs';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import Button from '../../../../shared/ui/Button.jsx';
import c from '../../../../shared/ui/controls.module.css';
import { UnsavedChangesContext } from '../../../../shared/unsavedChanges.js';
import styles from '../../../../shared/restockLine.module.css';
import look from '../../../../shared/tabLook.module.css';
import table from '../../../../shared/ui/table.module.css';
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

/**
 * @param {boolean} startsOpen — the comparison stands open from the start: this product is the next to decide about
 * @param {function} onReload — after a decision, or when the server refused one
 * @param {function} onOpenTransfer — takes a transfer's id
 */
export default function RestockReviewLine({ line, requesterName, english, startsOpen = false, onReload, onOpenTransfer, showToast }) {
  const [panel, setPanel] = useState(startsOpen ? 'compare' : null);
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
  const tx = (ar, en) => (english ? en : ar);
  const lang = english ? 'en' : 'ar';
  const open = isLineOpen(line);
  const canClose = line.quantity == null || (line.remaining_quantity ?? 0) > 0;
  const canCompleteEstimate = line.quantity == null && line.status === 'partially_fulfilled';
  const hasTransfers = (line.transferred_quantity ?? 0) > 0;
  const name = line.product?.name || tx('بطاقة منتج', 'Product card');
  const source = comparison?.locations?.find((location) => location.id === sourceId);
  const quantityTyped = Boolean(source) && quantity !== suggestedQuantity;
  const guard = useContext(UnsavedChangesContext);

  // The panels of one line replace each other, with the reason or the quantity typed in them.
  async function afterAsking(action) {
    if ((closeReason || quantityTyped) && !await guard.confirmDiscard()) return;
    action();
  }

  // The chosen place opens its quantity, ready to be typed over or confirmed with Enter.
  useEffect(() => {
    const field = sourceId ? transferForm.current?.elements.quantity : null;
    field?.focus({ preventScroll: true });
    field?.select();
    transferForm.current?.scrollIntoView({ block: 'nearest' });
  }, [sourceId]);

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
      showToast({
        type: 'success',
        message: english
          ? <>Transfer <bdi dir="ltr">{reference}</bdi> created: {qtyText(value, true)} from <bdi>{storeDisplayName(source, english)}</bdi> to <bdi>{requesterName}</bdi>.</>
          : <>أُنشئ التحويل <bdi dir="ltr">{reference}</bdi>: {qtyText(value, false)} من <bdi>{storeDisplayName(source, english)}</bdi> إلى <bdi>{requesterName}</bdi>.</>,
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

  function decisionMessage(action) {
    const product = <bdi>{name}</bdi>;
    if (action === 'complete') return english ? <>{product} is marked as fulfilled.</> : <>اكتملت تلبية «{product}».</>;
    if (action === 'reopen') return english ? <>{product} waits for a decision again.</> : <>عاد «{product}» إلى بانتظار المعالجة.</>;
    if (action === 'awaiting-purchase') return english ? <>{product} awaits purchase.</> : <>صار «{product}» بانتظار الشراء.</>;
    if (hasTransfers) return english ? <>The rest of {product} is closed.</> : <>أُغلق المتبقي من «{product}».</>;
    return english ? <>{product} is closed unfulfilled.</> : <>أُغلق «{product}» دون تلبية.</>;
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
      showToast({ type: 'success', message: decisionMessage(action) });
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
  const best = comparison?.locations?.some((location) => location.is_recommended);

  return (
    <RestockLineSummary line={line} english={english} imageSrc={resolveImageUrl(line.product?.image)} onOpenTransfer={onOpenTransfer}>
      {open ? (
        <div className={styles.actions}>
          <Button size="sm" variant={panel === 'compare' ? 'ghost' : 'outline'} aria-expanded={panel === 'compare'} onClick={() => afterAsking(() => togglePanel('compare'))}>
            {panel === 'compare' ? tx('إخفاء المقارنة', 'Hide Comparison') : tx('مقارنة المواقع', 'Compare Locations')}
          </Button>
          {canCompleteEstimate ? (
            <Button size="sm" variant="outline" icon={CircleCheck} disabled={busy} onClick={() => afterAsking(() => runLineAction('complete'))}>{tx('تأكيد اكتمال التلبية', 'Mark Fulfilled')}</Button>
          ) : null}
          {line.status === 'awaiting_purchase' ? (
            <Button size="sm" variant="ghost" icon={RotateCcw} disabled={busy} onClick={() => afterAsking(() => runLineAction('reopen'))}>{tx('إعادة لبانتظار المعالجة', 'Revert to Pending')}</Button>
          ) : lineState(line) === 'moving' ? null : (
            <Button size="sm" variant="ghost" icon={Clock} disabled={busy} onClick={() => afterAsking(() => runLineAction('awaiting-purchase'))}>{tx('ضعه بانتظار الشراء', 'Mark Awaiting Purchase')}</Button>
          )}
          {canClose ? (
            <button type="button" className={`${c.dangerQuiet} ${c.sm}`} aria-expanded={panel === 'close'} onClick={() => afterAsking(() => togglePanel('close'))}>
              <XCircle size={16} strokeWidth={1.75} aria-hidden="true" />{hasTransfers ? tx('إغلاق المتبقي', 'Close Remainder') : tx('إغلاق دون تلبية', 'Close Unfulfilled')}
            </button>
          ) : null}
        </div>
      ) : null}

      {open && panel === 'compare' ? (
        <section className={styles.compare} aria-label={tx('مقارنة المواقع', 'Location comparison')}>
          <div className={styles.compareTop}>
            <strong>{tx('من أين نرسلها؟', 'Send it from where?')}</strong>
            <div className={styles.periods} role="group" aria-label={tx('فترة المبيعات', 'Sales period')}>
              {PERIODS.map((days) => (
                <button key={days} type="button" className={look.chip} aria-pressed={period === days} onClick={() => afterAsking(() => { setPeriod(days); clearTransfer(); })}>{PERIOD_LABELS[lang][days]}</button>
              ))}
            </div>
          </div>
          {comparisonLoading && !comparison ? <p className={styles.quiet} role="status">{tx('جارٍ تحميل المقارنة…', 'Loading comparison…')}</p> : null}
          {comparisonError ? (
            <ProductLoadFailure inPanel compact title={tx('تعذّر تحميل مقارنة المواقع', 'Could not load the location comparison')} error={comparisonError}
              onRetry={() => setComparisonAttempt((attempt) => attempt + 1)} english={english} />
          ) : null}
          {comparison ? (
            <table className={styles.compareTable} data-num="2 3" aria-busy={comparisonLoading}>
              <thead><tr>
                <th scope="col">{tx('الموقع', 'Location')}</th>
                <th scope="col">{tx('المتاح الآن', 'Available Now')}</th>
                <th scope="col">{tx('المبيعات', 'Sold')}<small>{PERIOD_LABELS[lang][period]}</small></th>
                <th scope="col"><span className="visually-hidden">{tx('إجراء', 'Action')}</span></th>
              </tr></thead>
              <tbody>
                {comparisonLocations(comparison.locations).map((location) => {
                  const first = location.is_recommended && !source;
                  return (
                    <tr key={location.id} data-best={location.is_recommended || undefined}>
                      <th scope="row">
                        <bdi>{storeDisplayName(location, english)}</bdi>
                        {location.is_requester ? <small>{tx('الجهة الطالبة', 'Requester')}</small> : location.is_recommended ? <small>{tx('أنسب مصدر', 'Best Surplus')}</small> : null}
                      </th>
                      <td data-name={tx('المتاح', 'Available')}>{location.available_quantity}</td>
                      <td data-name={tx('المبيعات', 'Sold')}>{location.sales_quantity}</td>
                      <td className={table.edge}>
                        {location.is_requester ? null : location.available_quantity > 0 ? (
                          <Button size="sm" variant={first || (!best && !source) ? 'primary' : 'outline'} aria-pressed={sourceId === location.id} disabled={busy || Boolean(allocationKey)} onClick={() => startTransfer(location)}>
                            {tx('تحويل من هنا', 'Transfer from here')}<span className="visually-hidden">: <bdi>{storeDisplayName(location, english)}</bdi></span>
                          </Button>
                        ) : <span className={styles.quiet}>{tx('لا رصيد', 'None left')}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}

          {source ? (
            <form ref={transferForm} className={styles.form} data-edited={quantityTyped} onSubmit={submitTransfer} noValidate>
              <strong>{english
                ? <>From <bdi>{storeDisplayName(source, english)}</bdi> to <bdi>{requesterName}</bdi></>
                : <>من <bdi>{storeDisplayName(source, english)}</bdi> إلى <bdi>{requesterName}</bdi></>}</strong>
              <div className={styles.inlineFormRow}>
                <label>
                  {tx('الكمية', 'Qty')}
                  <input
                    className={c.field}
                    type="number"
                    name="quantity"
                    min={1}
                    max={source.available_quantity || 1}
                    inputMode="numeric"
                    required
                    value={quantity}
                    disabled={busy || Boolean(allocationKey)}
                    aria-invalid={Boolean(transferError)}
                    aria-describedby={transferError ? transferErrorId : undefined}
                    onChange={(event) => { setQuantity(event.target.value); setTransferError(''); }}
                  />
                </label>
                <Button type="submit" icon={ArrowLeftRight} loading={busyAction === 'allocate'} disabled={busy}>{tx('تأكيد وإشعار المرسل', 'Confirm & Notify Sender')}</Button>
                <Button variant="ghost" disabled={busy || Boolean(allocationKey)} onClick={() => afterAsking(clearTransfer)}>{tx('إلغاء', 'Cancel')}</Button>
              </div>
              {isOverShip && !transferError ? (
                <p role="note" className={styles.warning}>
                  <CircleAlert size={15} aria-hidden="true" />
                  <span>
                    {english
                      ? `This is more than the ${qtyText(line.remaining_quantity, true)} still asked for. Confirm if you mean to send extra.`
                      : `${qtyText(requested, false)} تتجاوز المتبقي المطلوب (${qtyText(line.remaining_quantity, false)}). أكّد إذا كنت تقصد إرسال كمية إضافية.`}
                  </span>
                </p>
              ) : null}
              {transferError ? <p id={transferErrorId} role="alert" className={styles.error}><CircleAlert size={15} aria-hidden="true" /><span>{transferError}</span></p> : null}
              {allocationKey && !busy ? <p className={styles.quiet}>{tx('نتيجة هذا التحويل غير مؤكدة. أعد المحاولة بالكمية نفسها لتأكيده بأمان.', 'This transfer has an unknown result. Retry the same quantity to safely confirm it.')}</p> : null}
            </form>
          ) : null}
        </section>
      ) : null}

      {open && panel === 'close' ? (
        <form className={styles.form} data-edited={Boolean(closeReason)} noValidate onSubmit={(event) => { event.preventDefault(); runLineAction('close', closeReason.trim()); }}>
          <label>
            {tx('سبب الإغلاق (اختياري)', 'Close reason (optional)')}
            <input
              className={c.field}
              dir="auto"
              type="text"
              name="close_reason"
              autoComplete="off"
              autoFocus
              maxLength={2000}
              value={closeReason}
              disabled={busy}
              onChange={(event) => setCloseReason(event.target.value)}
              placeholder={tx('مثال: توقف إنتاج المنتج مؤقتاً', 'e.g. temporarily out of production')}
            />
          </label>
          <div className={styles.actions}>
            <Button type="submit" variant="danger" loading={busyAction === 'close'} disabled={busy}>{tx('تأكيد الإغلاق', 'Confirm Close')}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => afterAsking(() => togglePanel('close'))}>{tx('إلغاء', 'Cancel')}</Button>
          </div>
        </form>
      ) : null}

      {actionError ? <p className={styles.error} role="alert"><CircleAlert size={15} aria-hidden="true" /><span>{actionError}</span></p> : null}
    </RestockLineSummary>
  );
}
