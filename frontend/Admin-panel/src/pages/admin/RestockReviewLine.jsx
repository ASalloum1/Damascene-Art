import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeftRight, BarChart3, CheckCircle2, Clock3, RotateCcw, XCircle } from 'lucide-react';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import {
  allocateRestockLine,
  describeApiError,
  fetchRestockComparison,
  updateRestockLine,
} from '../../api/adminApi.js';
import { toLatinNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './ProductRequestsManagement.module.css';

function idempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `restock-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function transferStatus(status, english) {
  const labels = {
    awaiting_sender: english ? 'Awaiting sender' : 'بانتظار المرسل',
    in_transit: english ? 'In transit' : 'قيد النقل',
    shortage: english ? 'Shortage reported' : 'نقص مسجّل',
    received: english ? 'Received' : 'مستلم',
    completed: english ? 'Received' : 'مستلم',
    resolved: english ? 'Resolved' : 'تمت التسوية',
    cancelled: english ? 'Cancelled' : 'ملغى',
  };
  return labels[status] || status;
}

function transferEventText(type, english) {
  const labels = {
    created: english ? 'Created' : 'إنشاء',
    shipped: english ? 'Shipped' : 'شُحن',
    receipt: english ? 'Receipt confirmed' : 'تأكيد الاستلام',
    found_reported: english ? 'Found quantity reported' : 'تسجيل كمية موجودة',
    found_released: english ? 'Found quantity released' : 'إتاحة الكمية الموجودة',
    lost: english ? 'Quantity recorded lost' : 'تسجيل الكمية كمفقودة',
  };
  return labels[type] || type;
}

function actionText(action, english) {
  const labels = {
    transfer_created: english ? 'Transfer created' : 'إنشاء تحويل',
    awaiting_purchase: english ? 'Awaiting purchase' : 'بانتظار الشراء',
    reopened: english ? 'Reopened' : 'إعادة فتح',
    completed: english ? 'Marked complete' : 'تأكيد الاكتمال',
    closed: english ? 'Closed' : 'إغلاق',
  };
  return labels[action] || action;
}

function eventDate(value, english) {
  if (!value) return '';
  const locale = english ? 'en' : 'ar-SY-u-nu-latn';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export default function RestockReviewLine({ line, english, onReload, onNavigate }) {
  const [panel, setPanel] = useState(null);
  const [period, setPeriod] = useState(30);
  const [comparison, setComparison] = useState(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [sourceId, setSourceId] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [allocationKey, setAllocationKey] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [actionError, setActionError] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [lastAllocation, setLastAllocation] = useState(null);
  const [comparisonVersion, setComparisonVersion] = useState(0);
  const decisionKeys = useRef({});
  const comparisonId = useId();
  const closeId = useId();
  const formatDigits = toLatinNum;
  const open = ['pending', 'partially_fulfilled', 'awaiting_purchase'].includes(line.status);
  const canClose = line.quantity == null || (line.remaining_quantity ?? 0) > 0;
  const canCompleteEstimate = line.quantity == null
    && (line.received_quantity ?? 0) > 0
    && (line.outstanding_quantity ?? 0) === 0;

  useEffect(() => {
    if (panel !== 'compare') return undefined;
    const controller = new AbortController();
    setComparisonLoading(true);
    setComparisonError('');
    fetchRestockComparison(line.id, period, { signal: controller.signal })
      .then((result) => setComparison(result?.comparison ?? null))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('RestockReviewLine.loadComparison: comparison failed', { lineId: line.id, days: period, status: error?.status });
        setComparisonError(describeApiError(error, english ? 'Branch comparison could not be loaded.' : 'تعذّر تحميل مقارنة الفروع.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setComparisonLoading(false);
      });
    return () => controller.abort();
  }, [comparisonVersion, english, line.id, panel, period]);

  function togglePanel(nextPanel) {
    setActionError('');
    const next = panel === nextPanel ? null : nextPanel;
    setPanel(next);
    if (next !== 'compare') {
      setSourceId(null);
      setQuantity('');
      setAllocationKey('');
    }
    if (next !== 'close') setCloseReason('');
  }

  function beginTransfer(location) {
    const limit = Math.min(
      location.available_quantity,
      line.remaining_quantity == null ? location.available_quantity : line.remaining_quantity,
    );
    setSourceId(location.id);
    setQuantity(String(Math.max(0, limit)));
    setAllocationKey('');
    setActionError('');
  }

  async function submitTransfer(event) {
    event.preventDefault();
    const selectedLocation = comparison?.locations?.find((location) => location.id === sourceId);
    const parsedQuantity = Number(quantity);
    const maximum = selectedLocation ? Math.min(
      selectedLocation.available_quantity,
      line.remaining_quantity == null ? selectedLocation.available_quantity : line.remaining_quantity,
    ) : 0;
    if (!selectedLocation || !Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > maximum) {
      setActionError(english ? 'Enter a whole quantity within the available balance and remaining request.' : 'أدخل كمية صحيحة ضمن الرصيد المتاح والكمية المتبقية من الطلب.');
      return;
    }

    const key = allocationKey || idempotencyKey();
    setAllocationKey(key);
    setBusyAction('allocate');
    setActionError('');
    try {
      const result = await allocateRestockLine(line.id, {
        source_store_id: sourceId,
        quantity: parsedQuantity,
        idempotency_key: key,
      });
      const allocation = result?.allocation;
      setLastAllocation(allocation || null);
      setSourceId(null);
      setQuantity('');
      setAllocationKey('');
      setComparisonVersion((version) => version + 1);
      onReload();
    } catch (error) {
      console.error('RestockReviewLine.submitTransfer: allocation failed', { lineId: line.id, sourceId, status: error?.status });
      setActionError(describeApiError(error, english ? 'Transfer could not be created. Retry this same quantity or refresh the comparison.' : 'تعذّر إنشاء التحويل. أعد المحاولة بالكمية نفسها أو حدّث المقارنة.'));
      if (error?.status) setAllocationKey('');
    } finally {
      setBusyAction('');
    }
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
      setPanel(null);
      setCloseReason('');
      onReload();
    } catch (error) {
      console.error('RestockReviewLine.runLineAction: decision failed', { lineId: line.id, action, status: error?.status });
      setActionError(describeApiError(error, english ? 'The request line could not be updated.' : 'تعذّر تحديث بند الطلب.'));
      if (error?.status) delete decisionKeys.current[keyId];
    } finally {
      setBusyAction('');
    }
  }

  const itemName = line.product?.name || (english ? 'Product' : 'صنف');
  const image = resolveImageUrl(line.product?.image);

  return (
    <div className={styles.restockReviewLine}>
      <div className={styles.restockLine}>
        {image ? <img className={styles.productImage} src={image} alt={itemName} /> : <div className={styles.productImage} aria-hidden="true"><ArrowLeftRight size={24} /></div>}
        <div className={styles.requestContent}>
          <div className={styles.requestFacts}>
            <strong>{itemName}</strong>
            <Badge text={restockStatus(line.status, english)} variant={restockVariant(line.status)} />
          </div>
          <div className={styles.requestFacts}>
            <span>{line.quantity == null ? (english ? 'Manager estimate' : 'تقدير المدير') : `${english ? 'Requested' : 'الكمية المطلوبة'}: ${formatDigits(line.quantity)}`}</span>
            <span>{english ? 'Current balance' : 'الرصيد الحالي'}: <bdi dir="ltr">{formatDigits(line.current_balance ?? 0)}</bdi></span>
            {(line.transferred_quantity ?? 0) > 0 ? <span>{english ? 'Allocated' : 'المحوّل'}: <bdi dir="ltr">{formatDigits(line.transferred_quantity)}</bdi></span> : null}
            {(line.received_quantity ?? 0) > 0 ? <span>{english ? 'Received' : 'المستلم فعلياً'}: <bdi dir="ltr">{formatDigits(line.received_quantity)}</bdi></span> : null}
            {(line.outstanding_quantity ?? 0) > 0 ? <span>{english ? 'In progress' : 'قيد التنفيذ'}: <bdi dir="ltr">{formatDigits(line.outstanding_quantity)}</bdi></span> : null}
            {line.quantity != null && line.remaining_quantity > 0 ? <span>{english ? 'Remaining' : 'المتبقي'}: <bdi dir="ltr">{formatDigits(line.remaining_quantity)}</bdi></span> : null}
            {(line.closed_quantity ?? 0) > 0 ? <span>{english ? 'Closed unmet' : 'المتبقي المغلق'}: <bdi dir="ltr">{formatDigits(line.closed_quantity)}</bdi></span> : null}
          </div>
          {line.close_reason ? <p className={styles.closeReasonNote}>{english ? 'Close reason' : 'سبب الإغلاق'}: {line.close_reason}</p> : null}
        </div>
      </div>

      {line.allocations?.length ? <section className={styles.restockHistory} aria-label={english ? `${itemName} transfer history` : `سجل تحويلات ${itemName}`}>
        <h3>{english ? 'Linked transfers' : 'التحويلات المرتبطة'}</h3>
        <ul>
          {line.allocations.map((allocation) => <li key={allocation.id}>
            <div className={styles.historyFacts}>
              <strong>{allocation.transfer.reference}</strong>
              <span>{english ? 'From' : 'من'} {allocation.source.name}</span>
              <Badge text={transferStatus(allocation.transfer.status, english)} variant={allocation.transfer.status === 'shortage' ? 'warning' : allocation.transfer.status === 'awaiting_sender' ? 'info' : 'default'} size="sm" />
            </div>
            <p>{english ? 'Allocated' : 'المحوّل'}: <bdi dir="ltr">{formatDigits(allocation.quantity)}</bdi> · {english ? 'Received' : 'المستلم فعلياً'}: <bdi dir="ltr">{formatDigits(allocation.transfer.received_quantity)}</bdi> · {english ? 'Outstanding' : 'المتبقي'}: <bdi dir="ltr">{formatDigits(allocation.transfer.outstanding_quantity)}</bdi></p>
            {allocation.transfer.events?.length ? <ul className={styles.transferEvents}>{allocation.transfer.events.map((event, index) => <li key={`${event.type}-${event.at || index}`}>
              <span>{transferEventText(event.type, english)}{event.quantity ? ` · ${formatDigits(event.quantity)}` : ''}</span>
              {event.actor_name ? <span>{event.actor_name}</span> : null}
              {event.at ? <time dateTime={event.at}>{eventDate(event.at, english)}</time> : null}
              {event.reason ? <span>{event.reason}</span> : null}
            </li>)}</ul> : null}
          </li>)}
        </ul>
      </section> : null}

      {line.events?.length ? <section className={styles.restockDecisionHistory} aria-label={english ? `${itemName} review history` : `سجل مراجعة ${itemName}`}>
        <h3>{english ? 'Review history' : 'سجل المراجعة'}</h3>
        <ul>{line.events.map((event, index) => <li key={`${event.action}-${event.at || index}`}>
          <span>{actionText(event.action, english)}{event.actor_name ? ` · ${event.actor_name}` : ''}</span>
          {event.reason ? <span>{english ? 'Reason' : 'السبب'}: {event.reason}</span> : null}
          {event.at ? <time dateTime={event.at}>{eventDate(event.at, english)}</time> : null}
        </li>)}</ul>
      </section> : null}

      {open ? <div className={styles.restockActions}>
        <Button size="sm" variant="outline" icon={BarChart3} aria-expanded={panel === 'compare'} aria-controls={comparisonId} onClick={() => togglePanel('compare')}>
          {panel === 'compare' ? (english ? 'Hide comparison' : 'إخفاء المقارنة') : (english ? 'Compare branches' : 'مقارنة الفروع')}
        </Button>
        {canCompleteEstimate ? <Button size="sm" variant="success" icon={CheckCircle2} loading={busyAction === 'complete'} disabled={Boolean(busyAction)} onClick={() => runLineAction('complete')}>
          {english ? 'Mark complete' : 'تأكيد الاكتمال'}
        </Button> : null}
        {line.status === 'awaiting_purchase' ? <Button size="sm" variant="outline" icon={RotateCcw} loading={busyAction === 'reopen'} disabled={Boolean(busyAction)} onClick={() => runLineAction('reopen')}>
          {english ? 'Reopen' : 'إعادة فتح'}
        </Button> : <Button size="sm" variant="outline" icon={Clock3} loading={busyAction === 'awaiting-purchase'} disabled={Boolean(busyAction)} onClick={() => runLineAction('awaiting-purchase')}>
          {english ? 'Awaiting purchase' : 'بانتظار الشراء'}
        </Button>}
        {canClose ? <Button size="sm" variant="danger" icon={XCircle} aria-expanded={panel === 'close'} aria-controls={closeId} onClick={() => togglePanel('close')}>
          {line.received_quantity > 0 ? (english ? 'Close remainder' : 'إغلاق المتبقي') : (english ? 'Close unfulfilled' : 'إغلاق دون تلبية')}
        </Button> : null}
      </div> : null}

      {panel === 'compare' ? <section className={styles.restockPanel} id={comparisonId} aria-label={english ? 'Branch comparison' : 'مقارنة الفروع'}>
        <div className={styles.comparisonHeader}>
          <h3>{english ? `Branch comparison: ${itemName}` : `مقارنة الفروع: ${itemName}`}</h3>
          <div className={styles.periodButtons} role="group" aria-label={english ? 'Sales period' : 'فترة المبيعات'}>
            {[7, 30, 90].map((days) => <Button key={days} size="sm" variant={period === days ? 'primary' : 'outline'} aria-pressed={period === days} onClick={() => { setPeriod(days); setSourceId(null); setQuantity(''); setAllocationKey(''); }}>
              {english ? `Last ${days} days` : `آخر ${formatDigits(days)} ${days === 30 ? 'يوماً' : 'أيام'}`}
            </Button>)}
          </div>
        </div>
        <p className={styles.comparisonNote}>{english ? 'Available excludes transfers awaiting sender. In-transit and shortage quantities are already reserved.' : 'الرصيد المتاح يخصم التحويلات بانتظار المرسل. والكميات قيد النقل أو النقص محسوبة ضمن المحجوز.'}</p>
        {comparisonLoading ? <p className={styles.loading} role="status">{english ? 'Loading comparison…' : 'جاري تحميل المقارنة…'}</p> : null}
        {comparisonError ? <p className={styles.error} role="alert">{comparisonError}</p> : null}
        {comparison && !comparisonLoading ? <div className={styles.comparisonTableWrap} role="region" aria-label={english ? 'Location balances and sales' : 'أرصدة المواقع ومبيعاتها'} tabIndex={0}>
          <table className={styles.comparisonTable}>
            <thead><tr>
              <th scope="col">{english ? 'Location' : 'الموقع'}</th>
              <th scope="col">{english ? 'Available now' : 'المتاح حالياً'}</th>
              <th scope="col">{english ? `Sold in ${formatDigits(period)} days` : `المبيعات خلال ${formatDigits(period)} يوماً`}</th>
              <th scope="col">{english ? 'Action' : 'إجراء'}</th>
            </tr></thead>
            <tbody>{comparison.locations.map((location) => {
              const max = Math.min(location.available_quantity, line.remaining_quantity == null ? location.available_quantity : line.remaining_quantity);
              return <tr key={location.id} className={location.is_recommended ? styles.comparisonRecommended : undefined}>
                <th scope="row">
                  {location.name}
                  {location.is_requester ? <span className={styles.comparisonTag}>{english ? 'Requester' : 'الفرع الطالب'}</span> : null}
                  {location.is_recommended ? <span className={styles.comparisonRecommendedTag}>{english ? 'Recommended source' : 'المصدر الأنسب'}</span> : null}
                </th>
                <td><bdi dir="ltr">{formatDigits(location.available_quantity)}</bdi></td>
                <td><bdi dir="ltr">{formatDigits(location.sales_quantity)}</bdi></td>
                <td>{location.is_requester ? '—' : max > 0 ? <Button size="sm" variant="outline" icon={ArrowLeftRight} disabled={Boolean(busyAction)} onClick={() => beginTransfer(location)}>
                  {english ? 'Transfer from here' : 'تحويل من هنا'}
                </Button> : <span>{english ? 'No available stock' : 'لا يوجد رصيد متاح'}</span>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div> : null}
        {sourceId != null ? <form className={styles.restockTransferForm} onSubmit={submitTransfer}>
          <h4>{english ? `Create transfer for ${line.product?.name || 'this item'}` : `إنشاء تحويل للصنف ${line.product?.name || ''}`}</h4>
          <p>{english ? 'From' : 'من'}: <strong>{comparison?.locations?.find((location) => location.id === sourceId)?.name}</strong> · {english ? 'To' : 'إلى'}: <strong>{comparison?.locations?.find((location) => location.is_requester)?.name}</strong></p>
          <label>{english ? 'Transfer quantity' : 'كمية التحويل'}
            <input type="number" min="1" max={Math.min(
              comparison?.locations?.find((location) => location.id === sourceId)?.available_quantity ?? 0,
              line.remaining_quantity == null ? (comparison?.locations?.find((location) => location.id === sourceId)?.available_quantity ?? 0) : line.remaining_quantity,
            )} step="1" inputMode="numeric" required value={quantity} disabled={Boolean(allocationKey || busyAction)} aria-label={english ? 'Transfer quantity' : 'كمية التحويل'} onChange={(event) => setQuantity(event.target.value)} />
          </label>
          <div className={styles.restockActions}>
            <Button type="submit" size="sm" icon={ArrowLeftRight} loading={busyAction === 'allocate'} disabled={Boolean(busyAction) || Number(quantity) < 1}>
              {english ? 'Create linked transfer' : 'إنشاء تحويل مرتبط بالطلب'}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={Boolean(busyAction || allocationKey)} onClick={() => { setSourceId(null); setQuantity(''); setAllocationKey(''); }}>
              {english ? 'Cancel' : 'إلغاء'}
            </Button>
          </div>
          {allocationKey ? <p className={styles.comparisonNote}>{english ? 'This transfer has an unknown result. Retry the same quantity to safely confirm it.' : 'نتيجة هذا التحويل غير مؤكدة. أعد المحاولة بالكمية نفسها لتأكيده بأمان.'}</p> : null}
        </form> : null}
      </section> : null}

      {panel === 'close' ? <form className={styles.restockPanel} id={closeId} onSubmit={(event) => { event.preventDefault(); runLineAction('close', closeReason.trim()); }}>
        <h3>{line.received_quantity > 0 ? (english ? 'Close the remaining quantity' : 'إغلاق الكمية المتبقية') : (english ? 'Close this line unfulfilled' : 'إغلاق هذا البند دون تلبية')}</h3>
        <label className={styles.closeReasonField}>{english ? 'Reason (optional)' : 'سبب الإغلاق (اختياري)'}
          <input type="text" maxLength={2000} value={closeReason} disabled={Boolean(busyAction)} aria-label={english ? 'Close reason, optional' : 'سبب الإغلاق، اختياري'} placeholder={english ? 'Add a reason the requester can see' : 'أضف سبباً يظهر لمقدم الطلب'} onChange={(event) => setCloseReason(event.target.value)} />
        </label>
        <div className={styles.restockActions}>
          <Button type="submit" size="sm" variant="danger" loading={busyAction === 'close'} disabled={Boolean(busyAction)}>{english ? 'Confirm close' : 'تأكيد الإغلاق'}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={Boolean(busyAction)} onClick={() => togglePanel('close')}>{english ? 'Cancel' : 'إلغاء'}</Button>
        </div>
      </form> : null}

      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {lastAllocation ? <div className={styles.allocationSuccess} role="status">
        <strong>{english ? `Transfer ${lastAllocation.transfer.reference} created.` : `تم إنشاء التحويل ${lastAllocation.transfer.reference}.`}</strong>
        <span>{english ? `From ${lastAllocation.source.name}, ${formatDigits(lastAllocation.quantity)} requested.` : `من ${lastAllocation.source.name}، الكمية ${formatDigits(lastAllocation.quantity)}.`}</span>
        <Button size="sm" variant="outline" onClick={() => onNavigate?.('stock-transfers')}>{english ? 'View transfers' : 'عرض التحويلات'}</Button>
      </div> : null}
    </div>
  );
}

function restockStatus(status, english) {
  const labels = {
    pending: english ? 'Awaiting review' : 'بانتظار المعالجة',
    processing: english ? 'In review' : 'قيد المراجعة',
    partially_fulfilled: english ? 'Partially fulfilled' : 'تلبية جزئية',
    awaiting_purchase: english ? 'Awaiting purchase' : 'بانتظار الشراء',
    fulfilled: english ? 'Fulfilled' : 'تمت التلبية',
    closed: english ? 'Closed' : 'مغلق',
  };
  return labels[status] || status;
}

function restockVariant(status) {
  if (status === 'pending' || status === 'processing' || status === 'awaiting_purchase') return 'warning';
  if (status === 'closed') return 'default';
  return 'success';
}
