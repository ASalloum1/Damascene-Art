// Stores manager's transfers tab, ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983,
// "stores" role) over the real transfer API. History, found/lost resolution and the balance table stay.
import { useEffect, useMemo, useState } from 'react';
import { TransferRoute, TransferSummary, quantityProblem, transferQty, transferStyles as t, useTransferMotion } from '../../../../shared/StockTransferParts.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { cancellationMessage, transferFailure, transferSuccess } from '../../../../shared/transferFeedback.js';
import Button from '../../components/ui/Button.jsx';
import TransferActions from '../../../../shared/TransferActions.jsx';
import TransferList from '../../../../shared/TransferList.jsx';
import { TransferHistoryButton, TransferHistoryDialog } from '../../../../shared/TransferHistory.jsx';
import TransferCreateDialog from '../../../../shared/TransferCreateDialog.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { describeApiError, fetchStockTransfers, createStockTransfer, performStockTransferAction } from '../../api/adminApi.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { focusDashboardRecord } from '../../utils/dashboardNavigation.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './StockTransfers.module.css';

function actionKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const SAVED_DRAFT = {
  'report-found': { reportFound: '' },
  'resolve-found': { found: '' },
  'resolve-lost': { lost: '', reason: '' },
};

/** One step of closing a shortage: a quantity between 1 and `maximum`, empty for the one shown in it. */
function ShortageStep({ id, label, value = '', maximum, placeholder = '1', edited, english, onChange, children }) {
  const problem = value ? quantityProblem(value, maximum, english) : null;
  const errorId = `${id}-error`;
  const input = (
    <input
      id={id} type="number" min="1" max={maximum} value={value} placeholder={placeholder}
      aria-invalid={Boolean(problem)} aria-describedby={problem ? errorId : undefined}
      onChange={(event) => onChange(event.target.value)}
    />
  );
  return (
    <div className={styles.actionGroup} data-edited={edited ?? Boolean(value)}>
      <label htmlFor={id}>{label}</label>
      {children(input, Boolean(problem))}
      {problem ? <span id={errorId} className={styles.quantityError} role="alert">{problem}</span> : null}
    </div>
  );
}

export default function StockTransfersPage({ navigationOptions = {}, transferProductId = null }) {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const tx = (ar, en) => (english ? en : ar);
  const quantity = (value) => transferQty(value, english);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [revision, setRevision] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState({ sourceId: '', destinationId: '', productId: '', quantity: '1' });
  const [resolutionDrafts, setResolutionDrafts] = useState({});
  const [busyAction, setBusyAction] = useState('');

  const [formError, setFormError] = useState('');
  const [historyId, setHistoryId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  // «نقل بضاعة» chosen on a product (#243) opens the window on that product once the balances are in.
  const [pendingProductId, setPendingProductId] = useState(transferProductId);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchStockTransfers({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('StockTransfersPage: failed to load transfers', { status: error?.status, message: error?.message });
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!loading && data && navigationOptions.transferId) {
      focusDashboardRecord(`dashboard-transfer-${navigationOptions.transferId}`);
    }
  }, [data, loading, navigationOptions.transferId]);

  const locations = data?.locations || [];
  const products = data?.products || [];
  const transfers = useMemo(() => [...(data?.transfers || [])].sort((left, right) => right.id - left.id), [data]);
  const { scope, captureJourney, forgetJourney } = useTransferMotion(transfers);
  const balances = data?.balances || [];
  const sourceLocation = locations.find((location) => String(location.id) === String(draft.sourceId));
  const destinationOptions = locations.filter((location) => location.id !== sourceLocation?.id);
  const destinationLocation = destinationOptions.find((location) => String(location.id) === String(draft.destinationId));
  const selectedProduct = products.find((product) => String(product.id) === draft.productId);
  const sourceBalance = balances.find((balance) => balance.store_id === sourceLocation?.id && balance.product_id === selectedProduct?.id);
  const available = Number(sourceBalance?.available_quantity || 0);
  const productBalances = balances.filter((balance) => balance.product_id === selectedProduct?.id);

  function refresh() {
    setRevision((value) => value + 1);
  }

  function openCreate(productId = null) {
    const wanted = productId === null ? null : Number(productId);
    const firstAvailableBalance = balances.find((balance) => balance.available_quantity > 0 && (wanted === null || balance.product_id === wanted));
    const firstSource = locations.find((location) => location.id === firstAvailableBalance?.store_id) || locations[0];
    const firstDestination = locations.find((location) => location.id !== firstSource?.id);
    setDraft({
      sourceId: String(firstSource?.id || ''),
      destinationId: String(firstDestination?.id || ''),
      productId: String(wanted ?? ''),
      quantity: '1',
    });
    setFormError('');
    setCreateOpen(true);
  }

  if (pendingProductId !== null && data) {
    setPendingProductId(null);
    // Never substitute another product when the requested one has no stock row.
    if (products.some((product) => product.id === Number(pendingProductId))) openCreate(pendingProductId);
  }

  function updateDraft(field, value) {
    setDraft((current) => {
      const next = { ...current, [field]: value };
      if (field === 'sourceId' && current.destinationId === value) {
        const destination = locations.find((location) => String(location.id) !== String(value));
        next.destinationId = String(destination?.id || '');
      }
      return next;
    });
    setFormError('');
  }

  async function submitCreate(event) {
    event.preventDefault();
    const count = Number(draft.quantity);
    if (!sourceLocation || !destinationLocation || !selectedProduct || !Number.isInteger(count) || count < 1 || count > available) {
      setFormError(tx('اختر موقعين مختلفين وكمية لا تتجاوز المتاح في موقع الإرسال.', 'Choose two different locations and a quantity within the sender\'s available stock.'));
      return;
    }

    setBusyAction('create');
    setFormError('');
    try {
      const result = await createStockTransfer({
        from_store_id: sourceLocation.id,
        to_store_id: destinationLocation.id,
        product_id: selectedProduct.id,
        quantity: count,
      });
      showToast({ type: 'success', message: transferSuccess(english, 'create', result.transfer) });
      setCreateOpen(false);
      refresh();
    } catch (error) {
      console.error('StockTransfersPage.submitCreate: failed', { status: error?.status, message: error?.message });
      const message = transferFailure(error, english, 'create');
      if (error?.status === 422 || error?.status === 409) setFormError(message);
      else showToast({ type: 'error', message });
    } finally {
      setBusyAction('');
    }
  }

  function setResolution(transferId, change) {
    setResolutionDrafts((current) => ({ ...current, [transferId]: { ...current[transferId], ...change } }));
  }

  async function runAction(transfer, action, quantityValue, reason = '') {
    const count = Number(quantityValue);
    const key = `${transfer.id}:${action}`;
    setBusyAction(key);
    setFormError('');
    try {
      const body = { quantity: count, idempotency_key: actionKey() };
      if (action === 'resolve-lost') body.reason = reason;
      if (action === 'ship' || action === 'receipt') captureJourney(transfer.id);
      const result = await performStockTransferAction(transfer.id, action, body);
      const message = action === 'report-found'
        ? tx(`أُبلغ عن العثور على ${transferQty(count, false, { afterPreposition: true })} في ${transfer.reference}. اعتمد فك الحجز لإغلاق النقص.`, `Reported ${quantity(count)} found on ${transfer.reference}. Approve the release to close the shortage.`)
        : transferSuccess(english, action, result.transfer, count);
      showToast({ type: 'success', message });
      // What was typed for this action is saved now, so it is no longer a draft.
      if (SAVED_DRAFT[action]) setResolution(transfer.id, SAVED_DRAFT[action]);
      refresh();
      return true;
    } catch (error) {
      forgetJourney();
      console.error(`StockTransfersPage.${action}: failed`, { transferId: transfer.id, status: error?.status, message: error?.message });
      if (action === 'ship' || action === 'receipt') {
        showToast({ type: 'error', message: transferFailure(error, english, action) });
      } else {
        setFormError(error?.status === 409 || error?.status === 422
          ? tx('تغيّر التحويل أو الرصيد. حدّث الصفحة ثم راجع الكمية.', 'The transfer or stock changed. Refresh the page and check the quantity.')
          : describeApiError(error, tx('تعذّر تحديث التحويل.', 'Could not update the transfer.')));
      }
    } finally {
      setBusyAction('');
    }
  }

  async function confirmCancel() {
    const transfer = cancelTarget;
    setFormError('');
    setBusyAction(`${transfer.id}:cancel`);
    try {
      await performStockTransferAction(transfer.id, 'cancel', { idempotency_key: actionKey() });
      showToast({ type: 'success', message: transferSuccess(english, 'cancel', transfer) });
      refresh();
    } catch (error) {
      console.error('StockTransfersPage.confirmCancel: failed', { transferId: transfer.id, status: error?.status });
      // #243: an operation error is a Toast, not a line inside the page.
      showToast({ type: 'error', message: transferFailure(error, english, 'cancel', true) });
    } finally {
      setCancelTarget(null);
      setBusyAction('');
    }
  }

  return (
    <section ref={scope} className={t.workspace} aria-labelledby="stock-transfers-heading" data-approved-theme="" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <TransferList
        headingId="stock-transfers-heading" english={english} allLocations
        Modal={Modal} balances={balances} locations={locations}
        Button={Button} EmptyState={EmptyState} loaded={Boolean(data)} error={loadError} onRetry={refresh}
        onCreate={() => openCreate()} canCreate={Boolean(products.length && locations.length)}
        beforeTools={formError && !createOpen ? <p className={styles.alert} role="alert">{formError}</p> : null}
      >
        {transfers.map((transfer) => {
          const pendingFound = Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity);
          const unclaimedShortage = Math.max(0, transfer.outstanding_quantity - pendingFound);
          const canShip = transfer.from.system_key === 'central-warehouse' && transfer.status === 'awaiting_sender';
          const canReceive = transfer.to.system_key === 'central-warehouse' && ['in_transit', 'shortage'].includes(transfer.status) && transfer.receivable_quantity > 0;
          // The admin speaks for the warehouse as its sender (#243): it reports what it found, then approves the release.
          const canReportFound = transfer.from.system_key === 'central-warehouse' && transfer.status === 'shortage' && unclaimedShortage > 0;
          const canResolveFound = transfer.status === 'shortage' && pendingFound > 0;
          const canResolveLost = transfer.status === 'shortage' && unclaimedShortage > 0;
          // A restock transfer can be cancelled too: its request line opens again (16.7).
          const canCancel = transfer.status === 'awaiting_sender';
          const busy = busyAction.startsWith(`${transfer.id}:`);
          const resolution = resolutionDrafts[transfer.id] || {};

          return (
            <article key={transfer.id} id={`dashboard-transfer-${transfer.id}`} tabIndex={-1} className={t.movement} data-status={transfer.status} data-transfer-id={transfer.id} aria-label={tx(`التحويل ${transfer.reference}`, `Transfer ${transfer.reference}`)}>
              <TransferSummary transfer={transfer} english={english} />
              <TransferRoute transfer={transfer} english={english} />
              <TransferActions
                transfer={transfer} english={english} busy={busy}
                canShip={canShip} canReceive={canReceive} canCancel={canCancel}
                hasShortageActions={canReportFound || canResolveFound || canResolveLost}
                onShip={() => runAction(transfer, 'ship', transfer.quantity)}
                onReceive={(count) => runAction(transfer, 'receipt', count)}
                onCancel={() => setCancelTarget(transfer)}
              >
                {canReportFound ? (
                  <ShortageStep
                    id={`admin-report-found-${transfer.id}`} label={tx('الكمية التي وُجدت في المستودع', 'Quantity found at the warehouse')}
                    value={resolution.reportFound} maximum={unclaimedShortage} english={english}
                    onChange={(reportFound) => setResolution(transfer.id, { reportFound })}
                  >
                    {(input, wrong) => (
                      <>
                        {input}
                        <Button variant="outline" loading={busy} disabled={wrong} onClick={() => runAction(transfer, 'report-found', resolution.reportFound || 1)}>{tx('إبلاغ عن كمية وُجدت', 'Report Found Quantity')}</Button>
                      </>
                    )}
                  </ShortageStep>
                ) : null}
                {canResolveFound ? (
                  <ShortageStep
                    id={`admin-found-${transfer.id}`} label={tx('الكمية التي أبلغ المرسل عن العثور عليها', 'Quantity the sender reported as found')}
                    value={resolution.found} maximum={pendingFound} placeholder={String(pendingFound)} english={english}
                    onChange={(found) => setResolution(transfer.id, { found })}
                  >
                    {(input, wrong) => (
                      <>
                        {input}
                        <Button variant="success" loading={busy} disabled={wrong} onClick={() => runAction(transfer, 'resolve-found', resolution.found || pendingFound)}>{tx('اعتماد فك الحجز', 'Approve Release')}</Button>
                      </>
                    )}
                  </ShortageStep>
                ) : null}
                {canResolveLost ? (
                  <ShortageStep
                    id={`admin-lost-${transfer.id}`} label={tx('الكمية المفقودة وسببها', 'Lost quantity and reason')}
                    value={resolution.lost} maximum={unclaimedShortage} edited={Boolean(resolution.lost || resolution.reason)} english={english}
                    onChange={(lost) => setResolution(transfer.id, { lost })}
                  >
                    {(input, wrong) => (
                      <div className={styles.lostInputs}>
                        {input}
                        <input
                          dir="auto" type="text" maxLength="2000" value={resolution.reason || ''} placeholder={tx('سبب الفاقد', 'Loss reason')}
                          aria-label={tx(`سبب الفاقد ${transfer.reference}`, `Loss reason ${transfer.reference}`)}
                          onChange={(event) => setResolution(transfer.id, { reason: event.target.value })}
                        />
                        <Button variant="danger" loading={busy} disabled={wrong || !resolution.reason?.trim()} onClick={() => runAction(transfer, 'resolve-lost', resolution.lost || 1, resolution.reason || '')}>{tx('تسجيل فاقد', 'Record Loss')}</Button>
                      </div>
                    )}
                  </ShortageStep>
                ) : null}
              </TransferActions>
              <TransferHistoryButton Button={Button} transfer={transfer} english={english} onOpen={setHistoryId} />
            </article>
          );
        })}
      </TransferList>

      <TransferHistoryDialog
        Modal={Modal} transfer={transfers.find((transfer) => transfer.id === historyId)}
        english={english} onClose={() => setHistoryId(null)}
      />

      <ConfirmModal
        isOpen={cancelTarget !== null}
        onClose={() => { if (!busyAction) setCancelTarget(null); }}
        onConfirm={confirmCancel}
        title={tx('إلغاء التحويل', 'Cancel Transfer')}
        message={cancellationMessage(cancelTarget, english)}
        confirmLabel={tx('إلغاء التحويل', 'Cancel Transfer')}
        cancelLabel={tx('تراجع', 'Keep Transfer')}
        loading={Boolean(cancelTarget && busyAction === `${cancelTarget.id}:cancel`)}
      />

      {createOpen ? <TransferCreateDialog
        Modal={Modal} Button={Button} onClose={() => setCreateOpen(false)} english={english}
        products={products} imageFor={resolveImageUrl} selectedProduct={selectedProduct}
        draft={draft} onChange={updateDraft}
        source={sourceLocation} sources={locations} destinations={destinationOptions}
        available={available} balances={productBalances}
        formId="admin-transfer-form" onSubmit={submitCreate} busy={busyAction === 'create'}
        error={formError ? <p className={styles.alert} role="alert">{formError}</p> : null}
      /> : null}
    </section>
  );
}
