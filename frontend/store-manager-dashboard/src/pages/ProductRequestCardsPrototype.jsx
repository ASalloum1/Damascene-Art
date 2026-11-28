/** Accepted photo-card prototype extended for Issue #86: multi-item restock requests, branch comparison, type/status filters, alphabetical product sort, full AR/EN & Light/Dark support. */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  Check,
  CircleAlert,
  CircleCheck,
  Clock,
  ExternalLink,
  GitMerge,
  Inbox,
  Maximize2,
  Plus,
  RotateCcw,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import Modal from '../components/ui/Modal.jsx';
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';
import ProductMultiImagesPrototype from './ProductMultiImagesPrototype.jsx';
import {
  MAX_PRODUCT_IMAGES,
  areImageListsEqual,
  imageDisplayLabel,
  normalizeImages,
  primaryImageOf,
} from './productMultiImagesPrototypeData.js';
import { quantityLabel, prototypePhoto } from './productRequestPrototypePhotos.js';
import { isLineOpen, isRequestOpen } from './productRequestPrototypeState.js';
import {
  PRODUCT_EN_NAMES,
  displayCount,
  displayDetails,
  displayMoney,
  displayName,
  displaySite,
  pluralItems,
  pluralRequests,
} from './qrLabelPrototypeUtils.jsx';
import styles from './ProductRequestCardsPrototype.module.css';
import reviewStyles from './ProductRequestReviewPrototype.module.css';

const SITES = ['المستودع', 'الميدان', 'باب توما', 'الأونلاين'];
const PERIOD_LABELS = {
  ar: { '7d': 'آخر 7 أيام', '30d': 'آخر 30 يوماً', '90d': 'آخر 90 يوماً' },
  en: { '7d': 'Last 7d', '30d': 'Last 30d', '90d': 'Last 90d' },
};
const LINE_STATUS_LABEL = {
  ar: {
    open: 'بانتظار المعالجة',
    partial: 'تلبية جزئية (مفتوح)',
    awaiting_purchase: 'بانتظار الشراء',
    fulfilled: 'تمت التلبية بتحويل',
    closed_partial: 'مغلق بعد تلبية جزئية',
    closed_unfulfilled: 'مغلق دون تلبية',
  },
  en: {
    open: 'Pending Action',
    partial: 'Partially Fulfilled (Open)',
    awaiting_purchase: 'Awaiting Purchase',
    fulfilled: 'Transfer Created',
    closed_partial: 'Closed (Partial)',
    closed_unfulfilled: 'Closed Unfulfilled',
  },
};

function qtyText(n, isEn) {
  return isEn ? `${n} pcs` : quantityLabel(n);
}

function lineRemaining(line) {
  if (line.requestedQty === null) return null;
  return Math.max(0, line.requestedQty - (line.transferredQty || 0) - (line.closedRemainder || 0));
}

function lineStatusClass(status) {
  if (status === 'fulfilled') return `${styles.statusPill} ${styles.statusSuccess}`;
  if (status === 'awaiting_purchase') return `${styles.statusPill} ${styles.statusPurple}`;
  if (status === 'open' || status === 'partial') return `${styles.statusPill} ${styles.statusWarning}`;
  return `${styles.statusPill} ${styles.statusNeutral}`;
}

function availableForAllocation(card, site, transfers = []) {
  if (!card || !site) return 0;
  const physical = card.stockByLocation?.[site] || 0;
  const pending = (transfers || []).reduce((sum, transfer) => {
    if (
      transfer.productId !== card.id ||
      transfer.sender !== site ||
      !['awaiting_sender', 'in_transit', 'shortage'].includes(transfer.status)
    ) {
      return sum;
    }
    return sum + Math.max(0, (transfer.sentQuantity || 0) - (transfer.receivedQuantity || 0));
  }, 0);
  return Math.max(0, physical - pending);
}

function bestSurplusSite(card, requesterSite, period, transfers = []) {
  if (!card) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const site of SITES) {
    if (site === requesterSite) continue;
    const avail = availableForAllocation(card, site, transfers);
    if (avail <= 0) continue;
    const sold = card.salesByPeriod?.[period]?.[site] || 0;
    const score = avail * 3 - sold;
    if (score > bestScore) {
      bestScore = score;
      best = site;
    }
  }
  return best;
}

function isDraftEdited(request, draft) {
  if (!request || !draft) return false;
  if (request.type === 'addition') {
    if ((draft.name ?? '') !== (request.productName ?? '')) return true;
    if (String(draft.price ?? '').trim() !== String(request.price ?? '').trim()) return true;
    if ((draft.details ?? '') !== (request.details ?? '')) return true;
    if (draft.nameEn !== undefined && draft.nameEn !== (request.productNameEn ?? '')) return true;
    if (draft.detailsEn !== undefined && draft.detailsEn !== (request.detailsEn ?? '')) return true;
    if (Array.isArray(draft.images) && !areImageListsEqual(draft.images, request.images || [])) return true;
    return false;
  }
  if (request.type === 'modification') {
    const orig = request.proposal || {};
    if ((draft.name ?? '') !== (orig.name ?? '')) return true;
    if (String(draft.price ?? '').trim() !== String(orig.price ?? '').trim()) return true;
    if ((draft.details ?? '') !== (orig.details ?? '')) return true;
    if (draft.nameEn !== undefined && draft.nameEn !== (orig.nameEn ?? '')) return true;
    if (draft.detailsEn !== undefined && draft.detailsEn !== (orig.detailsEn ?? '')) return true;
    if (Array.isArray(draft.images) && !areImageListsEqual(draft.images, orig.images || request.images || [])) return true;
    return false;
  }
  return false;
}

function typeLabel(type, isEn) {
  if (type === 'restock') return isEn ? 'Restock' : 'طلب تعبئة';
  if (type === 'addition') return isEn ? 'Addition' : 'طلب إضافة';
  return isEn ? 'Edit' : 'طلب تعديل';
}

function cardPhoto(item, catalogCards) {
  if (item.type === 'restock') {
    const first = item.lines?.[0];
    const card = catalogCards.find((c) => c.id === first?.productId);
    return primaryImageOf(card || item);
  }
  if (Array.isArray(item.images) && item.images.length > 0) return primaryImageOf(item);
  if (item.image) return item.image;
  const card = catalogCards.find((c) => c.id === item.productId);
  return primaryImageOf(card || item);
}

function RestockLineRow({
  request,
  line,
  card,
  lang,
  transfers = [],
  canReviewRestock,
  period,
  onPeriodChange,
  onCreateTransfer,
  onMarkPurchase,
  onMarkFulfilled,
  onRevertPending,
  onCloseLine,
  onActionSuccess,
}) {
  const isEn = lang === 'en';
  const [activePanel, setActivePanel] = useState(null); // 'compare' | 'close' | null
  const [transferSource, setTransferSource] = useState(null);
  const [transferQty, setTransferQty] = useState('1');
  const [transferError, setTransferError] = useState('');
  const [closeReason, setCloseReason] = useState('');

  const compareOpen = activePanel === 'compare';
  const closeOpen = activePanel === 'close';
  const open = isLineOpen(line);
  const rem = lineRemaining(line);
  const best = bestSurplusSite(card, request.store, period, transfers);
  const displayTitle = displayName(card || { id: line.productId, name: line.productName }, lang);
  const transferErrorId = `transfer-error-${line.lineId}`;
  const transferSourceMaxAvail = transferSource ? availableForAllocation(card, transferSource, transfers) : 0;
  const parsedTransferQty = Number(String(transferQty).trim());
  const isOverShip =
    rem !== null &&
    String(transferQty).trim() !== '' &&
    Number.isInteger(parsedTransferQty) &&
    parsedTransferQty > rem;

  function togglePanel(panel) {
    const next = activePanel === panel ? null : panel;
    setActivePanel(next);
    if (next !== 'compare') {
      setTransferSource(null);
      setTransferError('');
    }
  }

  function startTransfer(site) {
    const avail = availableForAllocation(card, site, transfers);
    const suggested = rem !== null ? Math.min(rem, avail) : Math.min(Math.max(1, Math.floor(avail / 2) || 1), avail);
    setTransferSource(site);
    setTransferQty(String(Math.max(1, suggested)));
    setTransferError('');
  }

  function confirmTransfer(event) {
    event.preventDefault();
    const maxAvail = availableForAllocation(card, transferSource, transfers);
    const trimmed = String(transferQty).trim();
    const qty = Number(trimmed);
    if (!transferSource) {
      setTransferError(isEn ? 'Select a source branch first.' : 'اختر الفرع المرسل أولاً.');
      return;
    }
    if (!trimmed || !Number.isInteger(qty) || qty < 1) {
      setTransferError(isEn ? 'Enter a whole number of at least 1 unit.' : 'أدخل عدداً صحيحاً لا يقل عن 1 قطعة.');
      return;
    }
    if (qty > maxAvail) {
      setTransferError(
        maxAvail === 0
          ? isEn
            ? `No units currently available for allocation at ${displaySite(transferSource, 'en')}.`
            : `لا توجد قطع متاحة للتخصيص حالياً في ${displaySite(transferSource, 'ar')}.`
          : isEn
          ? `Only ${maxAvail} ${maxAvail === 1 ? 'unit' : 'units'} available at ${displaySite(transferSource, 'en')}. Enter ${maxAvail} or less.`
          : `المتاح في ${displaySite(transferSource, 'ar')} هو ${qtyText(maxAvail, false)} فقط. أدخل ${displayCount(maxAvail)} أو أقل.`
      );
      return;
    }
    setTransferError('');
    const createdId = onCreateTransfer?.({
      requestId: request.id,
      lineId: line.lineId,
      productId: line.productId,
      sender: transferSource,
      receiver: request.store,
      quantity: qty,
    });
    onActionSuccess?.({
      kind: 'transfer',
      transferId: createdId || null,
      message: isEn
        ? `Transfer ${createdId || ''} created for ${displayTitle} (${qty} pcs from ${displaySite(transferSource, 'en')} to ${displaySite(request.store, 'en')}).`
        : `تم إنشاء التحويل ${createdId || ''} للصنف «${displayTitle}» (${qtyText(qty, false)} من ${displaySite(transferSource, 'ar')} إلى ${displaySite(request.store, 'ar')}).`,
    });
    setTransferSource(null);
    setActivePanel(null);
  }

  function handleMarkPurchase() {
    onMarkPurchase?.(request.id, line.lineId);
    onActionSuccess?.({
      kind: 'purchase',
      message: isEn
        ? `${displayTitle} marked as Awaiting Purchase.`
        : `تم تحديث حالة «${displayTitle}» إلى بانتظار الشراء.`,
    });
  }

  function handleMarkFulfilled() {
    onMarkFulfilled?.(request.id, line.lineId);
    setTransferSource(null);
    setActivePanel(null);
    onActionSuccess?.({
      kind: 'fulfilled',
      message: isEn
        ? `${displayTitle} marked as fulfilled (${qtyText(line.transferredQty, true)} allocated).`
        : `تم تأكيد اكتمال تلبية «${displayTitle}» (${qtyText(line.transferredQty, false)} محوّلة).`,
    });
  }

  function handleRevertPending() {
    onRevertPending?.(request.id, line.lineId);
    const nextLabel =
      (line.transferredQty || 0) > 0
        ? isEn
          ? 'Partially Fulfilled (Open)'
          : 'تلبية جزئية (مفتوح)'
        : isEn
        ? 'Pending Action'
        : 'بانتظار المعالجة';
    onActionSuccess?.({
      kind: 'revert',
      message: isEn
        ? `${displayTitle} reverted to ${nextLabel}.`
        : `تمت إعادة «${displayTitle}» إلى حالة «${nextLabel}».`,
    });
  }

  function confirmClose(event) {
    event.preventDefault();
    const hadTransfers = line.transferredQty > 0;
    onCloseLine?.(request.id, line.lineId, closeReason.trim());
    onActionSuccess?.({
      kind: 'close',
      message: isEn
        ? `${displayTitle} closed (${hadTransfers ? 'remaining quantity closed' : 'closed unfulfilled'}).`
        : `تم إغلاق البند «${displayTitle}» (${hadTransfers ? 'إغلاق المتبقي' : 'إغلاق دون تلبية'}).`,
    });
    setActivePanel(null);
    setCloseReason('');
  }

  return (
    <div className={styles.restockLine}>
      <div className={styles.restockLineHead}>
        <div className={styles.restockProduct}>
          <img src={card ? prototypePhoto(card) : prototypePhoto({ family: 'copper-tray' })} alt={displayTitle} />
          <div>
            <strong>{displayTitle}</strong>
            <div className={styles.productSku} dir="ltr">{line.productId}</div>
          </div>
        </div>
        <span className={lineStatusClass(line.status)}>{LINE_STATUS_LABEL[lang][line.status]}</span>
      </div>

      <div className={styles.restockMetrics}>
        <span className={styles.restockMetric}>
          {isEn ? 'Requested' : 'المطلوب'}:{' '}
          <strong>{line.requestedQty === null ? (isEn ? 'No qty (Manager decides)' : 'بلا كمية (تقدير المدير)') : qtyText(line.requestedQty, isEn)}</strong>
        </span>
        {line.transferredQty > 0 && (
          <span className={styles.restockMetric}>{isEn ? 'Transferred' : 'المحوّل'}: <strong>{qtyText(line.transferredQty, isEn)}</strong></span>
        )}
        {line.receivedQty > 0 && (
          <span className={styles.restockMetric}>{isEn ? 'Received' : 'المستلم فعلياً'}: <strong>{qtyText(line.receivedQty, isEn)}</strong></span>
        )}
        {rem !== null && rem > 0 && open && (
          <span className={styles.restockMetric}>{isEn ? 'Remaining' : 'المتبقي'}: <strong>{qtyText(rem, isEn)}</strong></span>
        )}
        {line.closedRemainder > 0 && (
          <span className={styles.restockMetric}>{isEn ? 'Closed unmet' : 'المتبقي المغلق'}: <strong>{qtyText(line.closedRemainder, isEn)}</strong></span>
        )}
        {line.transferIds?.length > 0 && (
          <span className={styles.restockMetric} dir="ltr">{isEn ? 'Transfers:' : 'تحويلات:'} {line.transferIds.join(', ')}</span>
        )}
      </div>

      {line.closeReason && (
        <p className={styles.closeReasonNote}>
          {isEn ? 'Close reason' : 'سبب الإغلاق'}: <strong>{isEn ? (line.closeReasonEn || line.closeReason) : line.closeReason}</strong>
        </p>
      )}

      {canReviewRestock && open && (
        <div className={styles.restockActions}>
          <button
            type="button"
            className={styles.restockBtnPrimary}
            aria-expanded={compareOpen}
            onClick={() => togglePanel('compare')}
          >
            <BarChart3 size={15} aria-hidden="true" />
            {compareOpen ? (isEn ? 'Hide Branch Comparison' : 'إخفاء مقارنة الفروع') : (isEn ? 'Compare Branches' : 'مقارنة الفروع')}
          </button>
          {line.requestedQty === null && line.status === 'partial' && (
            <button type="button" onClick={handleMarkFulfilled}>
              <CircleCheck size={15} aria-hidden="true" />
              {isEn ? 'Mark Fulfilled' : 'تأكيد اكتمال التلبية'}
            </button>
          )}
          {line.status === 'awaiting_purchase' ? (
            <button type="button" onClick={handleRevertPending}>
              <RotateCcw size={15} aria-hidden="true" />
              {isEn ? 'Revert to Pending' : 'إعادة لبانتظار المعالجة'}
            </button>
          ) : (
            <button type="button" onClick={handleMarkPurchase}>
              <Clock size={15} aria-hidden="true" />
              {isEn ? 'Awaiting Purchase' : 'بانتظار الشراء'}
            </button>
          )}
          <button
            type="button"
            className={styles.restockBtnDanger}
            aria-expanded={closeOpen}
            onClick={() => togglePanel('close')}
          >
            <XCircle size={15} aria-hidden="true" />
            {line.transferredQty > 0 ? (isEn ? 'Close Remainder' : 'إغلاق المتبقي') : (isEn ? 'Close Unfulfilled' : 'إغلاق دون تلبية')}
          </button>
        </div>
      )}

      {canReviewRestock && open && compareOpen && card && (
        <div className={styles.comparePanel}>
          <div className={styles.compareTop}>
            <strong>{isEn ? `Compare Branches — ${displayTitle}` : `مقارنة الفروع — ${displayTitle}`}</strong>
            <div className={styles.pillGroup} role="group" aria-label={isEn ? 'Sales period' : 'فترة المبيعات'}>
              {['7d', '30d', '90d'].map((p) => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => onPeriodChange(p)}>
                  {PERIOD_LABELS[lang][p]}
                </button>
              ))}
            </div>
          </div>
          <table className={styles.compareTable}>
            <thead>
              <tr>
                <th>{isEn ? 'Location' : 'الموقع'}</th>
                <th>{isEn ? 'Available Now' : 'الرصيد المتاح حالياً'}</th>
                <th>{isEn ? `Sold (${PERIOD_LABELS.en[period]})` : `المبيعات (${PERIOD_LABELS.ar[period]})`}</th>
                <th>{isEn ? 'Action' : 'إجراء'}</th>
              </tr>
            </thead>
            <tbody>
              {SITES.map((site) => {
                const avail = availableForAllocation(card, site, transfers);
                const sold = card.salesByPeriod?.[period]?.[site] || 0;
                const isReq = site === request.store;
                const isBest = site === best;
                return (
                  <tr key={site} className={isBest ? styles.compareBest : ''}>
                    <td>
                      <strong>{displaySite(site, lang)}</strong>
                      {isReq && <span className={`${styles.statusPill} ${styles.compareTag}`}>{isEn ? 'Requester' : 'الفرع الطالب'}</span>}
                      {isBest && <span className={`${styles.statusPill} ${styles.statusSuccess} ${styles.compareTag}`}>{isEn ? 'Best Surplus' : 'أنسب مصدر'}</span>}
                    </td>
                    <td><strong>{displayCount(avail)}</strong></td>
                    <td>{displayCount(sold)}</td>
                    <td>
                      {isReq ? '—' : avail > 0 ? (
                        <button
                          type="button"
                          className={`${styles.compareActionBtn} ${isBest ? styles.restockBtnPrimary : ''}`}
                          onClick={() => startTransfer(site)}
                        >
                          <ArrowLeftRight size={13} aria-hidden="true" />
                          {isEn ? 'Transfer from here' : 'تحويل من هالفرع'}
                        </button>
                      ) : (
                        <span className={styles.noSurplusText}>
                          {isEn ? 'No surplus' : 'لا يوجد فائض'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {transferSource && (
            <form className={styles.inlinePanelForm} onSubmit={confirmTransfer} noValidate>
              <strong>{isEn ? `Confirm Transfer for ${request.id}` : `تأكيد تحويل مرتبط بالطلب ${request.id}`}</strong>
              <div className={styles.inlineFormRow}>
                <span>{isEn ? 'From' : 'من'}: <strong>{displaySite(transferSource, lang)}</strong></span>
                <span>{isEn ? 'To' : 'إلى'}: <strong>{displaySite(request.store, lang)}</strong></span>
                <label className={styles.inlineQtyLabel}>
                  {isEn ? 'Qty' : 'الكمية'}:
                  <input
                    type="number"
                    min={1}
                    max={transferSourceMaxAvail || 1}
                    required
                    value={transferQty}
                    aria-invalid={Boolean(transferError)}
                    aria-describedby={transferError ? transferErrorId : undefined}
                    onChange={(e) => {
                      setTransferQty(e.target.value);
                      if (transferError) setTransferError('');
                    }}
                    className={`${styles.inlineQtyInput} ${transferError ? styles.inlineQtyInputError : ''}`}
                  />
                </label>
                <button
                  type="submit"
                  className={`${styles.inlineFormBtn} ${styles.restockBtnPrimary}`}
                >
                  {isEn ? 'Confirm & Notify Sender' : 'تأكيد وإشعار المرسل'}
                </button>
                <button
                  type="button"
                  className={styles.inlineFormBtn}
                  onClick={() => { setTransferSource(null); setTransferError(''); }}
                >
                  {isEn ? 'Cancel' : 'إلغاء'}
                </button>
              </div>
              {isOverShip && !transferError && (
                <p
                  role="note"
                  className={styles.statusWarning}
                  style={{
                    margin: 0,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: 'var(--font-size-xs)',
                    fontWeight: 600,
                  }}
                >
                  <CircleAlert size={15} aria-hidden="true" />
                  <span>
                    {isEn
                      ? `Heads up: ${parsedTransferQty} pcs exceeds the remaining requested quantity (${rem} pcs). You can still confirm if you intend to send extra.`
                      : `تنبيه: الكمية المدخلة (${qtyText(parsedTransferQty, false)}) تتجاوز المتبقي المطلوب (${qtyText(rem, false)}). يمكنك المتابعة إذا كنت تقصد إرسال كمية إضافية.`}
                  </span>
                </p>
              )}
              {transferError && (
                <p id={transferErrorId} role="alert" className={styles.transferError}>
                  <CircleAlert size={15} aria-hidden="true" />
                  <span>{transferError}</span>
                </p>
              )}
              <small className={styles.inlineFormHint}>
                {isEn
                  ? 'Sender receives a prep notification immediately; track shipment & receipt in Transfers.'
                  : 'يصل إشعار التجهيز فوراً للفرع المرسل، وتُتابع الشحنة وتأكيد الاستلام في تبويب «التحويلات».'}
              </small>
            </form>
          )}
        </div>
      )}

      {canReviewRestock && open && closeOpen && (
        <form className={styles.inlinePanelForm} onSubmit={confirmClose}>
          <strong>{line.transferredQty > 0 ? (isEn ? 'Close Remaining Quantity' : 'إغلاق المتبقي من البند') : (isEn ? 'Close Item Unfulfilled' : 'إغلاق البند دون تلبية')}</strong>
          <label className={styles.closeReasonField}>
            {isEn ? 'Close reason (optional — can be left blank)' : 'سبب الإغلاق (اختياري — يمكن تركه فارغاً)'}
            <input
              type="text"
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              placeholder={isEn ? 'e.g. Temporarily out of production or supplier unavailable' : 'مثال: تعذّر التوريد أو توقف إنتاج الصنف مؤقتاً'}
            />
          </label>
          <div className={styles.restockActions}>
            <button type="submit" className={styles.restockBtnDanger}>{isEn ? 'Confirm Close' : 'تأكيد الإغلاق'}</button>
            <button type="button" onClick={() => setActivePanel(null)}>{isEn ? 'Cancel' : 'إلغاء'}</button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function ProductRequestCardsPrototype({
  model,
  lang = 'ar',
  transfers = [],
  fields,
  impact,
  decision,
  readOnly = false,
  canReviewRestock = true,
  statusFilter = 'open',
  onStatusFilterChange,
  sortBy = 'newest',
  onSortByChange,
  period = '30d',
  onPeriodChange,
  onCreateTransfer,
  onMarkPurchase,
  onMarkFulfilled,
  onRevertPending,
  onCloseLine,
  onOpenTransfers,
}) {
  const isEn = lang === 'en';
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('new');
  const [query, setQuery] = useState('');
  const [summaryLightboxOpen, setSummaryLightboxOpen] = useState(false);
  const [summaryLightboxIndex, setSummaryLightboxIndex] = useState(0);
  const [actionFeedback, setActionFeedback] = useState(null);
  const [linkAttachScene, setLinkAttachScene] = useState(false);
  const [linkPromoteScene, setLinkPromoteScene] = useState(false);
  const feedbackRef = useRef(null);

  useEffect(() => {
    if (!actionFeedback) return;
    const frameId = window.requestAnimationFrame(() => {
      feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [actionFeedback]);

  const request = model.selectedRequest;
  const items = model.visibleRequests;
  const matches = model.catalogCards.filter((card) =>
    `${card.id} ${card.name} ${PRODUCT_EN_NAMES[card.id]?.name || ''} ${card.details}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );

  const alphaGroups = useMemo(() => {
    if (sortBy !== 'product') return [];
    const rows = [];
    for (const req of items) {
      if (req.type === 'restock') {
        for (const line of req.lines) {
          const card = model.catalogCards.find((c) => c.id === line.productId);
          rows.push({
            key: `${req.id}:${line.lineId}`,
            productId: line.productId,
            productName: displayName(card || { id: line.productId, name: line.productName }, lang),
            photo: card ? prototypePhoto(card) : prototypePhoto(req),
            request: req,
            line,
          });
        }
      } else {
        rows.push({
          key: `${req.id}:single`,
          productId: req.productId || req.id,
          productName: (isEn && req.productNameEn) || displayName({ id: req.productId, name: req.productName, productNameEn: req.productNameEn }, lang),
          photo: cardPhoto(req, model.catalogCards),
          request: req,
          line: null,
        });
      }
    }
    rows.sort((a, b) => a.productName.localeCompare(b.productName, isEn ? 'en' : 'ar'));
    const grouped = [];
    for (const row of rows) {
      const last = grouped[grouped.length - 1];
      if (last && last.productName === row.productName) last.rows.push(row);
      else grouped.push({ productName: row.productName, photo: row.photo, rows: [row] });
    }
    return grouped;
  }, [items, sortBy, model.catalogCards, isEn, lang]);

  function chooseMode(value) {
    setMode(value);
    model.setLinkTargetId('');
  }

  function closeModal() {
    setOpen(false);
    setSummaryLightboxOpen(false);
    setSummaryLightboxIndex(0);
    setActionFeedback(null);
    model.setRejecting(false);
  }

  function show(item) {
    setSummaryLightboxOpen(false);
    setSummaryLightboxIndex(0);
    setActionFeedback(null);
    setLinkAttachScene(false);
    setLinkPromoteScene(false);
    model.selectRequest(item.id);
    setMode(item.existingProductId ? 'link' : 'new');
    model.setLinkTargetId(item.existingProductId || '');
    setQuery('');
    setOpen(true);
  }

  const activeDraftImages = normalizeImages(
    request?.status === 'approved'
      ? request.images || []
      : model.selectedDraft?.images ||
      request?.proposal?.images ||
      request?.images ||
      model.selectedCard?.images ||
      []
  );
  const summaryGallery = activeDraftImages
    .filter((img) => img.reviewChange !== 'removed')
    .map((img, idx) => ({
      ...img,
      alt: imageDisplayLabel(img, idx, lang),
    }));

  const statusText = (item) => {
    if (item.type === 'restock') return isRequestOpen(item) ? (isEn ? 'Open' : 'مفتوح') : (isEn ? 'Closed' : 'مغلق');
    return isEn
      ? { pending: 'Pending Review', approved: 'Approved', linked: 'Linked to Catalog', rejected: 'Rejected' }[item.status]
      : { pending: 'بانتظار المراجعة', approved: 'تم الاعتماد', linked: 'تم الربط بمنتج موجود', rejected: 'مرفوض' }[item.status];
  };

  const ForwardArrow = isEn ? ArrowRight : ArrowLeft;
  const BackArrow = isEn ? ArrowLeft : ArrowRight;
  const isLinking = request && mode === 'link' && request.type === 'addition';
  const footerClassName = request
    ? `${styles.footer} ${request.status === 'pending' && !isLinking ? styles.decisionFooter : ''} ${isLinking ? styles.linkingFooter : ''} ${request.type === 'modification' ? styles.modificationFooter : ''}`
    : styles.footer;

  const footer = !request ? null : readOnly || request.type === 'restock' ? (
    <div className={styles.footer}>
      <span className={styles.footerHint}>
        <CircleCheck size={18} aria-hidden="true" />
        {request.type === 'restock'
          ? isEn
            ? 'Every line action updates immediately in My Requests and Transfers.'
            : 'كل تعديل على بنود التعبئة يُحفظ فوراً ويظهر للفرع والتحويلات.'
          : isEn
          ? 'Live status of your submitted request.'
          : 'متابعة حالة طلبك المرسل.'}
      </span>
      <button type="button" className={styles.primary} onClick={closeModal}>
        <BackArrow size={16} aria-hidden="true" />
        {isEn ? 'Back to Requests' : 'العودة إلى الطلبات'}
      </button>
    </div>
  ) : request.status !== 'pending' ? (
    <div className={footerClassName}>
      <span className={styles.footerHint}><CircleCheck size={18} aria-hidden="true" />{isEn ? 'Decision saved in review log' : 'القرار محفوظ في سجل المراجعة'}</span>
      <button type="button" className={styles.primary} onClick={closeModal}>
        <BackArrow size={16} aria-hidden="true" />
        {isEn ? 'Back to Requests' : 'العودة إلى الطلبات'}
      </button>
    </div>
  ) : model.rejecting ? (
    <div className={`${styles.footer} ${styles.rejectFooter}`}>
      <span className={styles.footerHint}>
        <CircleAlert size={16} aria-hidden="true" />
        {isEn ? 'Choose a rejection reason above to confirm, or cancel to go back.' : 'اختر سبب الرفض في النموذج أعلاه للتأكيد، أو اضغط إلغاء للرجوع.'}
      </span>
      <button type="button" className={styles.secondary} onClick={() => model.setRejecting(false)}>
        {isEn ? 'Cancel & Go Back' : 'إلغاء والرجوع'}
      </button>
    </div>
  ) : (
    <div className={footerClassName}>
      {request.type === 'addition' && (
        <div className={styles.footerContext}>
          <strong>{displaySite(request.store, lang)}</strong>
          <span>{isLinking && !model.candidate ? (isEn ? 'Select the existing product to link' : 'اختر المنتج الذي ستُضاف كميته إلى هذا المتجر') : isEn ? `Add ${request.quantity} pcs to this site only` : `إضافة ${quantityLabel(request.quantity)} إلى رصيد هذا المتجر فقط`}</span>
        </div>
      )}
      {isLinking ? (
        <div className={styles.linkActions}>
          <div className={styles.linkDecisionButtons}>
            <button className={styles.reject} type="button" onClick={() => model.setRejecting(true)}>{isEn ? 'Reject with Reason' : 'رفض مع السبب'}</button>
            <button
              className={styles.primary}
              type="button"
              disabled={!model.candidate}
              onClick={() => model.linkDuplicate({ linkAttachScene, linkPromoteScene })}
            >
              {isEn ? 'Confirm Link & Add Stock' : 'تأكيد الربط وإضافة الكمية'}
              <GitMerge size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.footerActions}>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              const edited = isDraftEdited(request, model.selectedDraft);
              if (request.type === 'addition') model.approveAddition(edited);
              else model.approveModification(edited);
            }}
          >
            <Check size={17} aria-hidden="true" />
            {isEn ? 'Approve' : 'قبول'}
          </button>
          <button type="button" className={styles.reject} onClick={() => model.setRejecting(true)}><X size={17} aria-hidden="true" />{isEn ? 'Reject with Reason' : 'رفض مع السبب'}</button>
        </div>
      )}
    </div>
  );

  return (
    <div className={styles.cardsPage}>
      <div className={styles.filterRow}>
        <div>
          <h2 className={styles.sectionTitle}>
            {readOnly ? (isEn ? 'My Submitted Requests' : 'طلباتي المرسلة') : (isEn ? 'Incoming Requests for Review' : 'الطلبات الواردة للمراجعة')}
          </h2>
          <p className={styles.sectionSubtitle}>
            {readOnly
              ? isEn ? 'Open any card to track per-item status and decisions.' : 'افتح أي بطاقة لمتابعة تفاصيل البنود وحالتها والقرارات.'
              : isEn ? 'Open a request card to inspect photos, compare branches, and decide.' : 'افتح بطاقة الطلب لمراجعة الصور والبيانات ومقارنة الفروع واتخاذ القرار.'}
          </p>
        </div>
        <div className={styles.filterControls}>
          <div className={styles.pillGroup} role="group" aria-label={isEn ? 'Request status' : 'حالة الطلبات'}>
            <button type="button" aria-pressed={statusFilter === 'open'} onClick={() => onStatusFilterChange?.('open')}>
              {isEn ? 'Open Requests' : 'الطلبات المفتوحة'}
            </button>
            <button type="button" aria-pressed={statusFilter === 'all'} onClick={() => onStatusFilterChange?.('all')}>
              {isEn ? 'All Statuses' : 'كل الحالات'}
            </button>
          </div>
          <div className={styles.pillGroup} role="group" aria-label={isEn ? 'Sort requests' : 'ترتيب الطلبات'}>
            <button type="button" aria-pressed={sortBy === 'newest'} onClick={() => onSortByChange?.('newest')}>
              <ArrowUpDown size={13} aria-hidden="true" />
              {isEn ? 'Newest First' : 'الأحدث أولاً'}
            </button>
            <button type="button" aria-pressed={sortBy === 'product'} onClick={() => onSortByChange?.('product')}>
              <ArrowUpDown size={13} aria-hidden="true" />
              {isEn ? 'Product Name (A–Z)' : 'اسم المنتج (أبجدي)'}
            </button>
          </div>
        </div>
      </div>

      {sortBy === 'newest' ? (
        <div className={styles.grid}>
          {items.map((item) => {
            const multi = item.type === 'restock' && item.lines.length > 1;
            const title =
              item.type === 'restock'
                ? item.lines.map((l) => displayName({ id: l.productId, name: l.productName }, lang)).join(' · ')
                : (isEn && item.productNameEn) || displayName({ id: item.productId, name: item.productName, productNameEn: item.productNameEn }, lang);
            return (
              <article className={styles.card} key={item.id}>
                <div className={styles.media}>
                  <img src={cardPhoto(item, model.catalogCards)} alt={title} />
                  <span className={styles.badge}>{statusText(item)}</span>
                  <span className={styles.typeBadge}>{typeLabel(item.type, isEn)}</span>
                  {item.type !== 'restock' && (item.images?.length || 0) > 1 && (
                    <span className={styles.photoCountBadge}>
                      {isEn ? `${item.images.length} photos` : `${item.images.length} صور`}
                    </span>
                  )}
                  {multi && (
                    <span className={styles.miniThumbs}>
                      {item.lines.slice(0, 3).map((l) => {
                        const c = model.catalogCards.find((x) => x.id === l.productId);
                        return <img key={l.lineId} src={c ? prototypePhoto(c) : prototypePhoto(item)} alt={displayName(c || { id: l.productId, name: l.productName }, lang)} />;
                      })}
                      <span>{pluralItems(item.lines.length, lang)}</span>
                    </span>
                  )}
                </div>
                <div className={styles.cardInfo}>
                  <span className={styles.requestMeta}>
                    <span dir="ltr">{item.id}</span>
                    <span>{isEn ? (item.submittedAtEn || item.submittedAt) : item.submittedAt}</span>
                  </span>
                  <h3>{title}</h3>
                  {item.sceneImage && <span className={styles.sceneMeta}>{isEn ? 'Marketing scene attached' : 'مشهد تسويقي مرفق'}</span>}
                  <p className={styles.store}>
                    <Store size={15} aria-hidden="true" />
                    {displaySite(item.store, lang)}
                    <span>
                      {item.type === 'restock'
                        ? item.lines.length === 1
                          ? item.lines[0].requestedQty === null
                            ? (isEn ? 'No qty' : 'بلا كمية')
                            : qtyText(item.lines[0].requestedQty, isEn)
                          : pluralItems(item.lines.length, lang)
                        : item.type === 'addition'
                        ? qtyText(item.quantity, isEn)
                        : isEn ? 'Shared card edit' : 'تعديل بيانات مشتركة'}
                    </span>
                  </p>
                  <div className={styles.cardBottom}>
                    <strong>
                      {item.type === 'restock'
                        ? isEn ? `${item.lines.filter(isLineOpen).length} open` : `${item.lines.filter(isLineOpen).length} مفتوح`
                        : displayMoney(item.price || item.proposal?.price, lang)}
                    </strong>
                    <button
                      type="button"
                      className={`${styles.open} ${styles.cardTrigger}`}
                      onClick={() => show(item)}
                      aria-label={`${readOnly ? (isEn ? 'View Details' : 'عرض التفاصيل') : (isEn ? 'Review Request' : 'مراجعة الطلب')}: ${title} (${item.id})`}
                    >
                      {readOnly ? (isEn ? 'View Details' : 'عرض التفاصيل') : (isEn ? 'Review Request' : 'مراجعة الطلب')}
                      <ForwardArrow size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={styles.alphaGroups}>
          {alphaGroups.map((group) => (
            <section key={group.productName} className={styles.alphaGroup}>
              <div className={styles.alphaGroupHead}>
                <div className={styles.restockProduct}>
                  <img src={group.photo} alt={group.productName} />
                  <strong>{group.productName}</strong>
                </div>
                <span className={styles.statusPill}>{pluralRequests(group.rows.length, lang)}</span>
              </div>
              <div className={styles.alphaRows}>
                {group.rows.map((row) => (
                  <div key={row.key} className={styles.alphaRow}>
                    <div className={styles.alphaRowMeta}>
                      <strong>{displaySite(row.request.store, lang)}</strong>
                      <span dir="ltr" className={styles.alphaRowId}>
                        {row.request.id}
                      </span>
                      <span className={styles.statusPill}>{typeLabel(row.request.type, isEn)}</span>
                      {row.line && (
                        <>
                          <span className={styles.restockMetric}>
                            {isEn ? 'Requested' : 'المطلوب'}:{' '}
                            <strong>{row.line.requestedQty === null ? (isEn ? 'No qty (Manager decides)' : 'بلا كمية (تقدير المدير)') : qtyText(row.line.requestedQty, isEn)}</strong>
                          </span>
                          <span className={lineStatusClass(row.line.status)}>{LINE_STATUS_LABEL[lang][row.line.status]}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => show(row.request)}
                      className={styles.alphaOpenBtn}
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      {isEn ? 'Open Original Request' : 'فتح الطلب الأصلي'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {!items.length && (
        <div className={styles.empty} role="status">
          <Inbox size={32} aria-hidden="true" />
          <strong>{isEn ? 'No requests match the current filters.' : 'لا توجد طلبات مطابقة للفلاتر الحالية.'}</strong>
          <p>{statusFilter === 'open' ? (isEn ? 'Switch to All Statuses to view closed and resolved requests.' : 'يمكنك عرض «كل الحالات» لمشاهدة الطلبات المغلقة والمحسومة أيضاً.') : (isEn ? 'Try another request type.' : 'جرّب تغيير نوع الطلب.')}</p>
        </div>
      )}

      {request && (
        <Modal isOpen={open} onClose={closeModal} title={`${readOnly ? (isEn ? 'Request Details' : 'تفاصيل الطلب') : (isEn ? 'Review Request' : 'مراجعة الطلب')} ${request.id}`} size="xl" footer={footer}>
          <div className={`${reviewStyles.page} ${styles.review}`} dir={isEn ? 'ltr' : 'rtl'}>
            {request.type === 'restock' ? (
              <>
                <div className={styles.restockModalHead}>
                  <p className={styles.restockModalMeta}>
                    {isEn ? 'Requested by' : 'جهة الطلب'}: <strong>{displaySite(request.store, lang)}</strong> · {isEn ? (request.submittedAtEn || request.submittedAt) : request.submittedAt}
                  </p>
                  <span className={styles.statusPill}>{statusText(request)}</span>
                </div>
                {actionFeedback && (
                  <div
                    ref={feedbackRef}
                    role="status"
                    aria-live="polite"
                    className={`${reviewStyles.resolutionPanel} ${styles.feedbackBanner}`}
                  >
                    <div className={styles.feedbackBody}>
                      <span className={`${reviewStyles.resolutionIcon} ${styles.feedbackIcon}`}>
                        <CircleCheck size={19} aria-hidden="true" />
                      </span>
                      <div>
                        <strong>
                          {actionFeedback.kind === 'transfer'
                            ? isEn
                              ? `Transfer Created${actionFeedback.transferId ? ` (${actionFeedback.transferId})` : ''}`
                              : `تم إنشاء التحويل${actionFeedback.transferId ? ` (${actionFeedback.transferId})` : ''}`
                            : actionFeedback.kind === 'fulfilled'
                            ? isEn ? 'Line Marked Fulfilled' : 'تم تأكيد اكتمال التلبية'
                            : actionFeedback.kind === 'revert'
                            ? isEn ? 'Reverted to Pending' : 'تمت الإعادة لبانتظار المعالجة'
                            : actionFeedback.kind === 'purchase'
                            ? isEn ? 'Marked Awaiting Purchase' : 'تم التحديث إلى بانتظار الشراء'
                            : isEn ? 'Restock Line Closed' : 'تم إغلاق البند'}
                        </strong>
                        <p>{actionFeedback.message}</p>
                      </div>
                    </div>
                    <div className={styles.feedbackActions}>
                      {actionFeedback.kind === 'transfer' && onOpenTransfers && (
                        <button
                          type="button"
                          className={`${styles.feedbackPrimaryBtn} ${styles.restockBtnPrimary}`}
                          onClick={() => {
                            closeModal();
                            onOpenTransfers();
                          }}
                        >
                          <Truck size={15} aria-hidden="true" />
                          {isEn ? 'View in Transfers' : 'عرض في التحويلات'}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={isEn ? 'Dismiss confirmation' : 'إغلاق الإشعار'}
                        className={`${reviewStyles.secondaryButton} ${styles.feedbackDismissBtn}`}
                        onClick={() => setActionFeedback(null)}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
                <div className={styles.restockLines}>
                  {request.lines.map((line) => (
                    <RestockLineRow
                      key={line.lineId}
                      request={request}
                      line={line}
                      card={model.catalogCards.find((c) => c.id === line.productId)}
                      lang={lang}
                      transfers={transfers}
                      canReviewRestock={!readOnly && canReviewRestock}
                      period={period}
                      onPeriodChange={onPeriodChange}
                      onCreateTransfer={onCreateTransfer}
                      onMarkPurchase={onMarkPurchase}
                      onMarkFulfilled={onMarkFulfilled}
                      onRevertPending={onRevertPending}
                      onCloseLine={onCloseLine}
                      onActionSuccess={setActionFeedback}
                    />
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className={styles.summary}>
                  <button
                    type="button"
                    className={styles.photoPreview}
                    onClick={() => {
                      const primaryIdx = Math.max(0, summaryGallery.findIndex((img) => img.isPrimary));
                      setSummaryLightboxIndex(primaryIdx);
                      setSummaryLightboxOpen(true);
                    }}
                    aria-label={isEn ? 'Zoom product photo' : 'تكبير صورة المنتج'}
                    title={isEn ? 'Full preview' : 'معاينة مكبّرة'}
                  >
                    <img src={cardPhoto(request, model.catalogCards)} alt={displayName(request, lang)} />
                    <span className={styles.photoZoomChip} aria-hidden="true">
                      <Maximize2 size={14} />
                    </span>
                  </button>
                  <div>
                    <p>{statusText(request)}</p>
                    <h3>{displayName(request, lang)}</h3>
                    <p>{isEn ? 'Submitted by' : 'المتجر المقدّم'}: <strong>{displaySite(request.store, lang)}</strong></p>
                    {request.type === 'addition' && <p>{isEn ? 'Quantity to add' : 'الكمية المطلوب إضافتها'}: {qtyText(request.quantity, isEn)}</p>}
                    <p>{(isEn ? (request.detailsEn || request.proposal?.detailsEn) : null) || displayDetails(request, lang) || request.proposal?.details}</p>
                  </div>
                </div>
                {(mode === 'new' || request.type === 'modification' || readOnly || request.status !== 'pending') && activeDraftImages.length > 0 && (
                  <ProductMultiImagesPrototype
                    lang={lang}
                    images={activeDraftImages}
                    productName={displayName(request, lang)}
                    title={
                      request.type === 'modification'
                        ? (readOnly || request.status !== 'pending'
                          ? (isEn ? 'Proposed / Approved Photos' : 'الصور المقترحة / المعتمدة')
                          : (isEn ? 'Proposed Photos (Editable before Approval)' : 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)'))
                        : (isEn ? 'Submitted Product Photos' : 'صور الطلب المرفوعة')
                    }
                    readOnly={readOnly || request.status !== 'pending'}
                    showSandboxTools={!readOnly && request.status === 'pending'}
                    onChange={(nextImgs) => model.updateDraft('images', nextImgs)}
                  />
                )}
                {!readOnly && request.status === 'pending' && request.type === 'addition' && (
                  <>
                    <div className={styles.choices} role="group" aria-label={isEn ? 'Handling mode' : 'طريقة معالجة الطلب'}>
                      <button type="button" disabled={Boolean(request.existingProductId)} aria-pressed={mode === 'new'} onClick={() => chooseMode('new')}>
                        <Plus size={20} aria-hidden="true" />
                        <span><strong>{isEn ? 'Create New Product' : 'إضافة منتج جديد'}</strong><small>{isEn ? 'New shared catalog card' : 'بطاقة جديدة في الكتالوج المشترك'}</small></span>
                        {mode === 'new' && <Check size={17} aria-hidden="true" />}
                      </button>
                      <button type="button" aria-pressed={mode === 'link'} onClick={() => chooseMode('link')}>
                        <GitMerge size={20} aria-hidden="true" />
                        <span><strong>{isEn ? 'Link to Existing Product' : 'ربط بمنتج موجود'}</strong><small>{isEn ? 'Same item, add to site stock' : 'نفس الصنف، مع إضافة رصيد المتجر'}</small></span>
                        {mode === 'link' && <Check size={17} aria-hidden="true" />}
                      </button>
                    </div>
                    {mode === 'link' && (
                      <section className={styles.linkSection} aria-label={isEn ? 'Select existing product' : 'اختيار المنتج الموجود'}>
                        <div className={styles.linkPhotosNote} role="note">
                          <CircleAlert size={15} aria-hidden="true" />
                          <span>
                            {isEn
                              ? 'Per ADR 0008, linking preserves the existing product photos and primary cover unchanged (submitted request photos are ignored).'
                              : 'وفق قرار الربط (ADR 0008)، تبقى صور البطاقة الموجودة وصورتها الأساسية كما هي تماماً دون تغيير.'}
                          </span>
                        </div>
                        <h3>{isEn ? 'Search and select matching product' : 'ابحث واختر المنتج الذي يمثّل نفس الصنف'}</h3>
                        <label>
                          {isEn ? 'Search catalog' : 'البحث في الكتالوج'}
                          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={isEn ? 'Name, SKU, or details' : 'اسم المنتج أو رقمه أو مواصفاته'} />
                        </label>
                        <div className={styles.results}>
                          {matches.map((card) => (
                            <button type="button" key={card.id} aria-pressed={model.candidate?.id === card.id} onClick={() => model.setLinkTargetId(card.id)}>
                              <img src={primaryImageOf(card)} alt={displayName(card, lang)} />
                              <span>
                                <strong>{displayName(card, lang)}</strong>
                                <small>{card.id} · {displayMoney(card.price, lang)}</small>
                                <small>{displayDetails(card, lang)}</small>
                              </span>
                              {model.candidate?.id === card.id && <Check className={styles.selectedCheck} size={20} aria-hidden="true" />}
                            </button>
                          ))}
                        </div>
                        {model.candidate && request.sceneImage && (
                          <div className={styles.linkSceneBox}>
                            {(model.candidate.images?.length || 1) < MAX_PRODUCT_IMAGES ? (
                              <>
                                <label className={styles.linkSceneCheck}>
                                  <input
                                    type="checkbox"
                                    checked={linkAttachScene}
                                    onChange={(e) => {
                                      setLinkAttachScene(e.target.checked);
                                      if (!e.target.checked) setLinkPromoteScene(false);
                                    }}
                                  />
                                  <span>
                                    {isEn
                                      ? `Also append this request's marketing scene to ${model.candidate.id} (${MAX_PRODUCT_IMAGES - (model.candidate.images?.length || 1)} slots available)`
                                      : `ضمّ المشهد التسويقي المرفق إلى البطاقة ${model.candidate.id} (متاح ${MAX_PRODUCT_IMAGES - (model.candidate.images?.length || 1)} خانات)`}
                                  </span>
                                </label>
                                {linkAttachScene && (
                                  <label className={styles.linkSceneCheck}>
                                    <input
                                      type="checkbox"
                                      checked={linkPromoteScene}
                                      onChange={(e) => setLinkPromoteScene(e.target.checked)}
                                    />
                                    <span>
                                      {isEn
                                        ? 'Also set this scene as Primary photo for the linked product'
                                        : 'تعيين هذا المشهد كصورة أساسية للبطاقة الموجودة'}
                                    </span>
                                  </label>
                                )}
                              </>
                            ) : (
                              <p className={styles.linkSceneFull}>
                                {isEn
                                  ? `Linked product gallery is full (${MAX_PRODUCT_IMAGES}/${MAX_PRODUCT_IMAGES}), so the attached marketing scene cannot be added.`
                                  : `معرض البطاقة الموجودة مكتمل (${MAX_PRODUCT_IMAGES}/${MAX_PRODUCT_IMAGES})، لذا لا يمكن ضمّ المشهد التسويقي.`}
                              </p>
                            )}
                          </div>
                        )}
                        {model.candidate && impact}
                      </section>
                    )}
                  </>
                )}
                {!readOnly && (mode === 'new' || request.type === 'modification') && request.status === 'pending' && (
                  <>{fields}{impact}{model.rejecting && decision}</>
                )}
                {!readOnly && mode === 'link' && request.status === 'pending' && model.rejecting && decision}
                {(readOnly || request.status !== 'pending') && <>{decision}{impact}</>}
              </>
            )}
          </div>
        </Modal>
      )}
      {request && summaryLightboxOpen && (
        <PrototypeImageLightbox
          lang={lang}
          src={summaryGallery[summaryLightboxIndex]?.url || cardPhoto(request, model.catalogCards)}
          alt={summaryGallery[summaryLightboxIndex]?.alt || displayName(request, lang)}
          title={isEn ? `Photo preview: ${displayName(request, lang)}` : `معاينة صور: ${displayName(request, lang)}`}
          gallery={summaryGallery.length > 0 ? summaryGallery : null}
          activeIndex={summaryLightboxIndex}
          onIndexChange={setSummaryLightboxIndex}
          onClose={() => setSummaryLightboxOpen(false)}
        />
      )}
    </div>
  );
}
