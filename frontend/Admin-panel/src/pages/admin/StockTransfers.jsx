// Stores manager's transfers tab, ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983,
// "stores" role) over the real transfer API. Notifications, history, found/lost resolution and the balance table stay.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Ban, Check, CheckCircle2, CircleAlert, Clock3, Package, Plus, Search, Truck } from 'lucide-react';
import { TransferBalances, TransferRoute, TransferSummary, actualActor, transferEventText, transferQty, transferStyles as t, transferTime, useTransferMotion, waitingText } from '../../../../shared/StockTransferParts.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import Button from '../../components/ui/Button.jsx';
import { productCode } from '../../../../shared/productCode.mjs';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { describeApiError, fetchStockTransfers, createStockTransfer, performStockTransferAction } from '../../api/adminApi.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { focusDashboardRecord } from '../../utils/dashboardNavigation.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './StockTransfers.module.css';

function ProductPhoto({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> : <Package size={24} aria-hidden="true" />;
}

function actionKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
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
  const [receiptDrafts, setReceiptDrafts] = useState({});
  const [resolutionDrafts, setResolutionDrafts] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const [formError, setFormError] = useState('');
  const [productSearch, setProductSearch] = useState('');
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
  const selectedProduct = products.find((product) => String(product.id) === String(draft.productId)) || products[0];
  const sourceBalance = balances.find((balance) => balance.store_id === sourceLocation?.id && balance.product_id === selectedProduct?.id);
  const available = Number(sourceBalance?.available_quantity || 0);
  const matchingProducts = products.filter((product) => `${product.name} ${product.id} QR-${productCode(product.id)}`.toLocaleLowerCase().includes(productSearch.trim().toLocaleLowerCase()));
  const productBalances = balances.filter((balance) => balance.product_id === selectedProduct?.id);

  function refresh() {
    setRevision((value) => value + 1);
  }

  function openCreate(productId = null) {
    const wanted = productId === null ? null : Number(productId);
    const firstAvailableBalance = balances.find((balance) => balance.available_quantity > 0 && (wanted === null || balance.product_id === wanted));
    const firstSource = locations.find((location) => location.id === firstAvailableBalance?.store_id) || locations[0];
    const firstProduct = products.find((product) => product.id === (wanted ?? firstAvailableBalance?.product_id)) || products[0];
    const firstDestination = locations.find((location) => location.id !== firstSource?.id);
    setDraft({
      sourceId: String(firstSource?.id || ''),
      destinationId: String(firstDestination?.id || ''),
      productId: String(firstProduct?.id || ''),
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
      if (field === 'sourceId') {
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
      showToast({ message: tx(`أُنشئ التحويل ${result.transfer.reference}`, `Transfer ${result.transfer.reference} created`), type: 'success' });
      setCreateOpen(false);
      refresh();
    } catch (error) {
      console.error('StockTransfersPage.submitCreate: failed', { status: error?.status, message: error?.message });
      setFormError(error?.status === 422
        ? tx('تغيّر الرصيد أو بيانات التحويل غير صالحة. راجع الكمية والوجهة.', 'Stock changed or the transfer details are invalid. Check the quantity and destination.')
        : describeApiError(error, tx('تعذّر إنشاء التحويل.', 'Could not create the transfer.')));
    } finally {
      setBusyAction('');
    }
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
      await performStockTransferAction(transfer.id, action, body);
      const message = action === 'ship'
        ? tx(`تم تأكيد إرسال ${transfer.reference}`, `Dispatch confirmed for ${transfer.reference}`)
        : action === 'report-found'
          ? tx(`أُبلغ عن العثور على ${quantity(count)} في ${transfer.reference}. اعتمد فك الحجز لإغلاق النقص.`, `Reported ${quantity(count)} found on ${transfer.reference}. Approve the release to close the shortage.`)
          : tx(`تم تحديث التحويل ${transfer.reference}`, `Transfer ${transfer.reference} updated`);
      showToast({ message, type: 'success' });
      refresh();
    } catch (error) {
      forgetJourney();
      console.error(`StockTransfersPage.${action}: failed`, { transferId: transfer.id, status: error?.status, message: error?.message });
      setFormError(error?.status === 409 || error?.status === 422
        ? tx('تغيّر التحويل أو الرصيد. حدّث الصفحة ثم راجع الكمية.', 'The transfer or stock changed. Refresh the page and check the quantity.')
        : describeApiError(error, tx('تعذّر تحديث التحويل.', 'Could not update the transfer.')));
    } finally {
      setBusyAction('');
    }
  }

  async function confirmCancel() {
    const transfer = cancelTarget;
    setBusyAction(`${transfer.id}:cancel`);
    try {
      await performStockTransferAction(transfer.id, 'cancel', { idempotency_key: actionKey() });
      showToast({ message: tx(`أُلغي التحويل ${transfer.reference}`, `Transfer ${transfer.reference} cancelled`), type: 'success' });
      refresh();
    } catch (error) {
      console.error('StockTransfersPage.confirmCancel: failed', { transferId: transfer.id, status: error?.status });
      // #243: an operation error is a Toast, not a line inside the page.
      showToast({
        type: 'error',
        message: apiErrorMessage(error, {
          lang: english ? 'en' : 'ar',
          byCode: {
            'transfer.not_cancellable': tx('غادر هذا التحويل موقع الإرسال أو أُلغي من قبل، فلم يعد ممكنًا إلغاؤه. حدّث الصفحة.', 'This transfer has left its sender or was already cancelled, so it can no longer be cancelled. Refresh the page.'),
          },
          fallback: tx('تعذّر إلغاء التحويل.', 'Could not cancel the transfer.'),
        }),
      });
    } finally {
      setCancelTarget(null);
      setBusyAction('');
    }
  }

  return (
    <section ref={scope} className={t.workspace} aria-labelledby="stock-transfers-heading" data-approved-theme="" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <header className={t.heading}>
        <div>
          <h2 id="stock-transfers-heading">{tx('تحويلات البضاعة', 'Stock Transfers')}</h2>
          <p>{tx('كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.', 'Every movement tracks creator, actual sender, and counted receiver. Stock changes only after count.')}</p>
        </div>
      </header>
      <div className={t.roleRow}>
        <span>{tx('الموقع الذي تديره', 'Managed location')}</span>
        <strong>{tx('كل المواقع والمستودع', 'All Sites & Warehouse')}</strong>
        <span className={t.permission}><CircleAlert size={15} aria-hidden="true" />{tx('صلاحية مدير المتاجر: كل الأرصدة', 'Stores Manager: all balances visible')}</span>
      </div>

      {loadError ? <div className={styles.loadError} role="alert"><span>{describeApiError(loadError, tx('تعذّر تحميل التحويلات.', 'Could not load transfers.'))}</span><Button variant="outline" size="sm" onClick={refresh}>{tx('إعادة المحاولة', 'Retry')}</Button></div> : null}
      {formError && !createOpen ? <p className={styles.alert} role="alert">{formError}</p> : null}
      {data?.notifications?.length ? <section className={styles.notifications} aria-label={tx('إشعارات التحويلات', 'Transfer notifications')}><h2>{tx('إشعارات التحويلات', 'Transfer notifications')}</h2><ul>{data.notifications.map((notification, index) => <li key={`${notification.title}:${index}`}><strong>{notification.title}</strong><span>{notification.description}</span></li>)}</ul></section> : null}

      <div className={t.tools}>
        <div>
          <h3>{tx('التحويلات', 'Transfers')}</h3>
          <p>{tx('الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.', 'Incoming and outgoing rows show destination name without exposing its stock.')}</p>
        </div>
        <button className={t.openTransfer} type="button" onClick={() => openCreate()} disabled={!locations.length || !products.length}>
          <Plus size={17} aria-hidden="true" />
          {tx('نقل بضاعة', 'Transfer Stock')}
        </button>
      </div>

      {loading && !data ? <p className={styles.state} role="status">{tx('جارٍ تحميل التحويلات والأرصدة...', 'Loading transfers and balances...')}</p> : null}
      {transfers.length ? (
        <div className={t.journeyList}>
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
              <div className={t.movementGroup} key={transfer.id}>
                <article id={`dashboard-transfer-${transfer.id}`} tabIndex={-1} className={t.movement} data-status={transfer.status} data-transfer-id={transfer.id} aria-label={tx(`التحويل ${transfer.reference}`, `Transfer ${transfer.reference}`)}>
                  <TransferSummary transfer={transfer} english={english} />
                  <TransferRoute transfer={transfer} english={english} />
                  <footer className={t.movementFooter}>
                    {canShip ? (
                      <div className={t.actionBlock}>
                        <p>{english
                          ? <><strong>Sender action:</strong> {actualActor(transfer.from, true)} confirms handover. Stock is reserved upon confirmation.</>
                          : <><strong>إجراء المرسل الفعلي:</strong> {actualActor(transfer.from)} يثبت التسليم. الحجز يصير بعد التأكيد.</>}</p>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'ship', transfer.quantity)}><Truck size={17} aria-hidden="true" />{tx(`تأكيد إرسال ${quantity(transfer.quantity)}`, `Confirm Dispatch (${quantity(transfer.quantity)})`)}</button>
                      </div>
                    ) : null}
                    {canReceive ? (
                      <div className={`${t.actionBlock} ${t.receiptControls}`}>
                        <div className={t.receiptEntry}>
                          <h4><label htmlFor={`admin-receipt-${transfer.id}`}>{tx('الكمية المستلمة الآن', 'Quantity received now')}</label></h4>
                          <div className={t.receiptQuantity}>
                            <input id={`admin-receipt-${transfer.id}`} aria-label={tx(`الكمية المستلمة الآن ${transfer.reference}`, `Received qty ${transfer.reference}`)} type="number" min="1" max={transfer.receivable_quantity} value={receiptDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setReceiptDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                            <span className={t.remainder}>{tx('باقي محجوز للتحقق:', 'Reserved remaining:')} {quantity(transfer.receivable_quantity)}</span>
                          </div>
                        </div>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'receipt', receiptDrafts[transfer.id] || 1)}><Check size={17} aria-hidden="true" />{tx('تأكيد استلام الكمية', 'Confirm Received Qty')}</button>
                      </div>
                    ) : null}
                    {canReportFound ? <div className={styles.actionGroup}><label htmlFor={`admin-report-found-${transfer.id}`}>{tx('الكمية التي وُجدت في المستودع', 'Quantity found at the warehouse')}</label><input id={`admin-report-found-${transfer.id}`} type="number" min="1" max={unclaimedShortage} value={resolution.reportFound || ''} placeholder="1" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], reportFound: event.target.value } }))} /><Button variant="outline" loading={busy} onClick={() => runAction(transfer, 'report-found', resolution.reportFound || 1)}>{tx('إبلاغ عن كمية وُجدت', 'Report Found Quantity')}</Button></div> : null}
                    {canResolveFound ? <div className={styles.actionGroup}><label htmlFor={`admin-found-${transfer.id}`}>{tx('الكمية التي أبلغ المرسل عن العثور عليها', 'Quantity the sender reported as found')}</label><input id={`admin-found-${transfer.id}`} type="number" min="1" max={pendingFound} value={resolution.found || ''} placeholder={String(pendingFound)} onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], found: event.target.value } }))} /><Button variant="success" loading={busy} onClick={() => runAction(transfer, 'resolve-found', resolution.found || pendingFound)}>{tx('اعتماد فك الحجز', 'Approve Release')}</Button></div> : null}
                    {canResolveLost ? <div className={styles.actionGroup}><label htmlFor={`admin-lost-${transfer.id}`}>{tx('الكمية المفقودة وسببها', 'Lost quantity and reason')}</label><div className={styles.lostInputs}><input id={`admin-lost-${transfer.id}`} type="number" min="1" max={unclaimedShortage} value={resolution.lost || ''} placeholder="1" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], lost: event.target.value } }))} /><input aria-label={tx(`سبب الفاقد ${transfer.reference}`, `Loss reason ${transfer.reference}`)} type="text" maxLength="2000" value={resolution.reason || ''} placeholder={tx('سبب الفاقد', 'Loss reason')} onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], reason: event.target.value } }))} /><Button variant="danger" loading={busy} disabled={!resolution.reason?.trim()} onClick={() => runAction(transfer, 'resolve-lost', resolution.lost || 1, resolution.reason || '')}>{tx('تسجيل فاقد', 'Record Loss')}</Button></div></div> : null}
                    {!canShip && !canReceive && !canReportFound && !canResolveFound && !canResolveLost ? (
                      <p className={t.waiting}>
                        {['received', 'resolved'].includes(transfer.status) ? <CheckCircle2 size={18} aria-hidden="true" /> : transfer.status === 'cancelled' ? <Ban size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}
                        <span>{waitingText(transfer, english)}</span>
                      </p>
                    ) : null}
                    {canCancel ? <button type="button" className={t.reset} disabled={busy} onClick={() => setCancelTarget(transfer)}><Ban size={16} aria-hidden="true" />{tx('إلغاء التحويل', 'Cancel Transfer')}</button> : null}
                  </footer>
                  {transfer.events?.length ? <details className={styles.history}><summary>{tx('سجل الحركة', 'Movement history')} ({transfer.events.length})</summary><ul>{transfer.events.map((event, index) => <li key={`${event.type}:${index}`}><strong>{event.actor_name || tx('المستخدم', 'User')}</strong><span>{transferEventText(event, english)}</span><time>{transferTime(event.at, english)}</time></li>)}</ul></details> : null}
                </article>
              </div>
            );
          })}
        </div>
      ) : !loading && !loadError ? <EmptyState icon={Truck} title={tx('لا توجد تحويلات بعد', 'No transfers yet')} description={tx('أنشئ تحويلًا لمتابعة حركة المخزون بين المواقع.', 'Create a transfer to follow stock movement between locations.')} /> : null}

      <details className={styles.balanceDetails}>
        <summary>{tx('عرض أرصدة المواقع', 'Show location balances')}</summary>
        <div className={styles.tableWrap}><table><thead><tr><th>{tx('الموقع', 'Location')}</th><th>{tx('المنتج', 'Product')}</th><th>{tx('فعلي', 'On hand')}</th><th>{tx('محجوز', 'Reserved')}</th><th>{tx('متاح', 'Available')}</th></tr></thead><tbody>{balances.map((balance) => <tr key={`${balance.store_id}:${balance.product_id}`}><th scope="row">{balance.store_name}</th><td>{balance.product_name}</td><td>{quantity(balance.quantity)}</td><td>{quantity(balance.reserved_quantity)}</td><td><strong>{quantity(balance.available_quantity)}</strong></td></tr>)}</tbody></table></div>
      </details>

      <ConfirmModal
        isOpen={cancelTarget !== null}
        onClose={() => { if (!busyAction) setCancelTarget(null); }}
        onConfirm={confirmCancel}
        title={tx('إلغاء التحويل', 'Cancel Transfer')}
        message={cancelTarget ? [
          tx(`سيُلغى التحويل ${cancelTarget.reference} (${cancelTarget.product_name}، ${quantity(cancelTarget.quantity)}) قبل إرساله، ولن تتحرك أي كمية. لا يمكن التراجع عن الإلغاء.`, `Transfer ${cancelTarget.reference} (${cancelTarget.product_name}, ${quantity(cancelTarget.quantity)}) will be cancelled before dispatch, and no stock will move. This cannot be undone.`),
          cancelTarget.request_number
            ? tx(`سيعود طلب التزويد ${cancelTarget.request_number} مفتوحًا بالكمية التي لن تصل، لتوفّرها من مصدر آخر.`, `Restock request ${cancelTarget.request_number} opens again for the quantity that will not arrive, so you can supply it from another source.`)
            : '',
        ].filter(Boolean).join(' ') : ''}
        confirmLabel={tx('إلغاء التحويل', 'Cancel Transfer')}
        cancelLabel={tx('تراجع', 'Keep Transfer')}
        loading={Boolean(cancelTarget && busyAction === `${cancelTarget.id}:cancel`)}
      />

      <Modal isOpen={createOpen} onClose={() => { if (busyAction) return; setCreateOpen(false); setProductSearch(''); }} title={tx('نقل بضاعة', 'Transfer Stock')} size="lg" variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')} footer={(
        <div className={t.transferFooter}>
          <span>{tx('الكمية بتنحجز بعد تأكيد المرسل الفعلي.', 'Quantity is reserved after the actual sender confirms.')}</span>
          <button className={t.submitTransfer} type="submit" form="admin-transfer-form" aria-busy={busyAction === 'create'} disabled={busyAction === 'create' || !available || !sourceLocation || !destinationLocation || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1 || Number(draft.quantity) > available}>
            {tx('إنشاء تحويل', 'Create Transfer')}
            {english ? <ArrowRight size={17} aria-hidden="true" /> : <ArrowLeft size={17} aria-hidden="true" />}
          </button>
        </div>
      )}>
        <form id="admin-transfer-form" className={t.createForm} dir={english ? 'ltr' : 'rtl'} onSubmit={submitCreate}>
          {formError ? <p className={styles.alert} role="alert">{formError}</p> : null}
          <div className={t.productPicker}>
            <label htmlFor="transfer-product-search">{tx('ابحث عن الصنف بالاسم أو الرقم', 'Search product by name or SKU')}</label>
            <div className={t.productSearch}>
              <Search size={18} aria-hidden="true" />
              <input id="transfer-product-search" type="search" placeholder={tx('مثال: صندوق موزاييك أو DA-518', 'e.g. Mosaic Box or DA-518')} value={productSearch} onChange={(event) => setProductSearch(event.target.value)} autoComplete="off" />
            </div>
            {productSearch.trim() ? (
              <div className={t.productResults} role="listbox" aria-label={tx('نتائج البحث عن الأصناف', 'Product search results')}>
                {matchingProducts.map((product) => (
                  <button key={product.id} type="button" role="option" aria-selected={selectedProduct?.id === product.id} onClick={() => { updateDraft('productId', String(product.id)); setProductSearch(''); }}>
                    <ProductPhoto product={product} />
                    <span><strong>{product.name}</strong><small dir="ltr">{productCode(product.id)}</small></span>
                    {selectedProduct?.id === product.id ? <Check size={17} aria-hidden="true" /> : null}
                  </button>
                ))}
                {!matchingProducts.length ? <p>{tx('ما لقينا صنف بهالاسم أو الرقم.', 'No matching product found.')}</p> : null}
              </div>
            ) : null}
            {selectedProduct ? (
              <div className={t.selectedProduct}>
                <ProductPhoto key={selectedProduct.id} product={selectedProduct} />
                <span><strong>{selectedProduct.name}</strong><small dir="ltr">{productCode(selectedProduct.id)}</small></span>
                <Check size={17} aria-hidden="true" />
              </div>
            ) : null}
          </div>
          <div className={t.transferFields}>
            <label>
              {tx('من موقع', 'From location')}
              <select value={sourceLocation?.id || ''} onChange={(event) => updateDraft('sourceId', event.target.value)}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
            </label>
            <label>
              {tx('إلى موقع', 'To location')}
              <select value={destinationLocation?.id || ''} onChange={(event) => updateDraft('destinationId', event.target.value)}>{destinationOptions.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
            </label>
          </div>
          <label>
            {tx('الكمية', 'Quantity')}
            <input type="number" min="1" max={available} step="1" value={draft.quantity} onChange={(event) => updateDraft('quantity', event.target.value)} />
          </label>
          <p className={t.transferAvailability}>{english
            ? `Available at ${sourceLocation?.name || 'the source'}: ${quantity(available)}. Destination name is shown while its stock remains private.`
            : `المتاح من ${sourceLocation?.name || 'المصدر'}: ${quantity(available)}. اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.`}</p>
        </form>
        {selectedProduct ? <div className={t.modalBalances}><TransferBalances productName={selectedProduct.name} rows={productBalances} allLocations english={english} /></div> : null}
      </Modal>
    </section>
  );
}
