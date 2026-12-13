// Transfers tab ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983) over the real
// transfer API. Notifications, movement history, found-stock reports and the balance table stay as working extras.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Ban, Check, CheckCircle2, CircleAlert, Clock3, Package, Plus, Search, Truck } from 'lucide-react';
import { TransferBalances, TransferRoute, TransferSummary, actualActor, transferEventText, transferQty, transferStyles as t, transferTime, useTransferMotion, waitingText } from '../../../shared/StockTransferParts.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import { productCode } from '../../../shared/productCode.mjs';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import styles from './StockTransfersPage.module.css';

function actionKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function transferSort(left, right) {
  return (right.id || 0) - (left.id || 0);
}

function ProductPhoto({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> : <Package size={24} aria-hidden="true" />;
}

export default function StockTransfersPage({ navigationOptions = {}, transferProductId = null }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const tx = (ar, en) => (english ? en : ar);
  const quantity = (value) => transferQty(value, english);
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const { data, error, isLoading, refresh } = useStoreResource('transfers');
  const [createOpen, setCreateOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [draft, setDraft] = useState({ productId: '', destinationId: '', quantity: '1' });
  const [receiptDrafts, setReceiptDrafts] = useState({});
  const [foundDrafts, setFoundDrafts] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);

  useEffect(() => {
    if (!isLoading && data && navigationOptions.transferId) {
      focusDashboardRecord(`dashboard-transfer-${navigationOptions.transferId}`);
    }
  }, [data, isLoading, navigationOptions.transferId]);

  const products = data?.products || [];
  const locations = data?.locations || [];
  const balances = useMemo(() => data?.balances || [], [data?.balances]);
  const notifications = data?.notifications || [];
  const currentLocation = data?.current_location;
  const transfers = useMemo(() => [...(data?.transfers || [])].sort(transferSort), [data]);
  const { scope, captureJourney, forgetJourney } = useTransferMotion(transfers);
  const productBalances = useMemo(() => new Map(balances.map((balance) => [balance.product_id, balance])), [balances]);
  const destinations = locations.filter((location) => location.id !== currentLocation?.id);
  const matchingProducts = products.filter((product) => (
    `${product.name} ${product.id} QR-${productCode(product.id)}`.toLocaleLowerCase().includes(productSearch.trim().toLocaleLowerCase())
  ));
  const selectedProduct = products.find((product) => String(product.id) === String(draft.productId)) || products[0];
  const selectedBalance = selectedProduct ? productBalances.get(selectedProduct.id) : null;
  const availableToTransfer = Number(selectedBalance?.available_quantity || 0);
  const selectedDestination = destinations.find((location) => String(location.id) === String(draft.destinationId));
  const isOnlineManager = user?.role === 'online-manager';

  // «نقل بضاعة» from a product's details (#86): open the window once, with that product chosen.
  const openedForProduct = useRef(null);
  useEffect(() => {
    if (transferProductId == null || !data || openedForProduct.current === transferProductId) return;
    openedForProduct.current = transferProductId;
    // A product this place holds no stock row for cannot be sent from here: leave the window closed rather than swap in another product.
    if (products.some((product) => product.id === transferProductId)) openCreate(transferProductId);
  });

  function closeCreate() {
    if (busyAction === 'create') return;
    setCreateOpen(false);
    setProductSearch('');
    setActionError('');
  }

  function openCreate(productId) {
    const chosen = products.find((product) => product.id === productId) || products[0];
    setDraft({
      productId: String(chosen?.id || ''),
      destinationId: String(destinations[0]?.id || ''),
      quantity: '1',
    });
    setCreateOpen(true);
    setActionError('');
  }

  async function createTransfer(event) {
    event.preventDefault();
    const count = Number(draft.quantity);
    if (!selectedProduct || !selectedDestination || !Number.isInteger(count) || count < 1 || count > availableToTransfer) {
      setActionError(tx('أدخل منتجًا ووجهة وكمية لا تتجاوز المتاح في موقعك.', 'Choose a product, a destination and a quantity within your available stock.'));
      return;
    }

    setBusyAction('create');
    setActionError('');
    try {
      const result = await request('createTransfer', {
        to_store_id: selectedDestination.id,
        product_id: selectedProduct.id,
        quantity: count,
      });
      setNotice({ text: tx(`أُنشئ التحويل ${result.transfer.reference}. المرسل الفعلي يؤكد الإرسال قبل حجز الكمية.`, `Transfer ${result.transfer.reference} created. The actual sender confirms dispatch before the quantity is reserved.`), transferId: result.transfer.id });
      setCreateOpen(false);
      setProductSearch('');
      refresh();
    } catch (requestError) {
      console.error('StockTransfersPage.createTransfer: request failed', {
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError(requestError?.status === 422
        ? tx('تغيّر الرصيد أو بيانات التحويل غير صالحة. راجع الكمية والوجهة.', 'Stock changed or the transfer details are invalid. Check the quantity and destination.')
        : tx('تعذّر إنشاء التحويل. أعد المحاولة.', 'Could not create the transfer. Try again.'));
    } finally {
      setBusyAction('');
    }
  }

  async function runAction(transfer, action) {
    const key = `${transfer.id}:${action}`;
    setBusyAction(key);
    setActionError('');
    try {
      if (action === 'ship') {
        captureJourney(transfer.id);
        await request('shipTransfer', transfer.id, actionKey());
        setNotice({ text: tx(`تأكد إرسال ${transfer.reference}. الكمية بقيت محجوزة خارج المتاح للبيع.`, `Dispatch confirmed for ${transfer.reference}. The quantity stays reserved outside available stock.`), transferId: transfer.id });
      } else if (action === 'receive') {
        const count = Number(receiptDrafts[transfer.id] || 1);
        if (!Number.isInteger(count) || count < 1 || count > transfer.receivable_quantity) {
          setActionError(tx('أدخل كمية صحيحة لا تتجاوز الكمية التي لم تُستلم بعد.', 'Enter a valid quantity no greater than what is still to be received.'));
          return;
        }
        captureJourney(transfer.id);
        await request('receiveTransfer', transfer.id, count, actionKey());
        setReceiptDrafts((current) => ({ ...current, [transfer.id]: '' }));
        setNotice({ text: tx(`سُجل استلام ${quantity(count)} من ${transfer.reference}.`, `Receipt of ${quantity(count)} recorded for ${transfer.reference}.`), transferId: transfer.id });
      } else if (action === 'found') {
        const count = Number(foundDrafts[transfer.id] || 1);
        const pendingFound = Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity);
        const unreported = Math.max(0, transfer.outstanding_quantity - pendingFound);
        if (!Number.isInteger(count) || count < 1 || count > unreported) {
          setActionError(tx('أدخل كمية صحيحة لا تتجاوز النقص المفتوح.', 'Enter a valid quantity no greater than the open shortage.'));
          return;
        }
        await request('reportFoundTransfer', transfer.id, count, actionKey());
        setFoundDrafts((current) => ({ ...current, [transfer.id]: '' }));
        setNotice({ text: tx(`أُبلغ عن العثور على ${quantity(count)}. يعتمد المشرف فك حجزها.`, `Reported ${quantity(count)} as found. The supervisor approves releasing it.`), transferId: transfer.id });
      }
      refresh();
    } catch (requestError) {
      forgetJourney();
      console.error(`StockTransfersPage.${action}: request failed`, {
        transferId: transfer.id,
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError(requestError?.status === 422 || requestError?.status === 409
        ? tx('تغيّر التحويل أو الرصيد. حدّث الصفحة وراجع الكمية.', 'The transfer or stock changed. Refresh the page and check the quantity.')
        : tx('تعذّر تحديث التحويل. أعد المحاولة.', 'Could not update the transfer. Try again.'));
    } finally {
      setBusyAction('');
    }
  }

  async function confirmCancel() {
    const transfer = cancelTarget;
    setBusyAction(`${transfer.id}:cancel`);
    try {
      await request('cancelTransfer', transfer.id, actionKey());
      setNotice({ text: tx(`أُلغي التحويل ${transfer.reference}. لم تتحرك أي كمية.`, `Transfer ${transfer.reference} cancelled. No stock moved.`), transferId: transfer.id });
      refresh();
    } catch (requestError) {
      console.error('StockTransfersPage.confirmCancel: request failed', { transferId: transfer.id, status: requestError?.status });
      // #243: an operation error is a Toast, not a line inside the page.
      showToast({
        type: 'error',
        message: apiErrorMessage(requestError, {
          lang: english ? 'en' : 'ar',
          byCode: {
            'transfer.not_cancellable': tx('غادر هذا التحويل موقعك أو أُلغي من قبل، فلم يعد ممكنًا إلغاؤه. حدّث الصفحة.', 'This transfer has left your location or was already cancelled, so it can no longer be cancelled. Refresh the page.'),
          },
          byStatus: {
            403: tx('هذا التحويل وجّهه مدير المتاجر، فيلغيه هو وحده.', 'The stores manager directed this transfer, so only they can cancel it.'),
          },
          fallback: tx('تعذّر إلغاء التحويل. أعد المحاولة.', 'Could not cancel the transfer. Try again.'),
        }),
      });
    } finally {
      setCancelTarget(null);
      setBusyAction('');
    }
  }

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setActionError('');
  }

  const selectedBalances = selectedBalance ? [{ ...selectedBalance, store_name: currentLocation?.name }] : [];

  return (
    <section ref={scope} className={t.workspace} aria-labelledby="transfers-heading" data-approved-theme="" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <header className={t.heading}>
        <div>
          <h2 id="transfers-heading">{tx('تحويلات البضاعة', 'Stock Transfers')}</h2>
          <p>{tx('كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.', 'Every movement tracks creator, actual sender, and counted receiver. Stock changes only after count.')}</p>
        </div>
      </header>
      <div className={t.roleRow}>
        <span>{tx('الموقع الذي تديره', 'Managed location')}</span>
        <strong>{currentLocation?.name}</strong>
        <span className={t.permission}><CircleAlert size={15} aria-hidden="true" />{tx('ما بتشوف إلا رصيد موقعك', 'Only your site balance is visible')}</span>
      </div>

      {error ? <div className={styles.loadError} role="alert"><span>{tx('تعذّر تحميل التحويلات والأرصدة.', 'Could not load transfers and balances.')}</span><button type="button" className={t.reset} onClick={refresh}>{tx('إعادة المحاولة', 'Retry')}</button></div> : null}
      {actionError && !createOpen ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {notifications.length ? (
        <section className={styles.notifications} aria-label={tx('إشعارات التحويلات', 'Transfer notifications')}>
          <h3>{tx('إشعارات التحويلات', 'Transfer notifications')}</h3>
          <ul>{notifications.map((notification, index) => <li key={`${notification.title}:${index}`}><strong>{notification.title}</strong><span>{notification.description}</span></li>)}</ul>
        </section>
      ) : null}

      <div className={t.tools}>
        <div>
          <h3>{tx('التحويلات', 'Transfers')}</h3>
          <p>{isOnlineManager
            ? tx('تظهر التحويلات التي تمس مخزون الأونلاين، مع اسم الوجهة من دون كشف رصيدها.', 'Transfers that touch online stock show the destination name without exposing its stock.')
            : tx('الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.', 'Incoming and outgoing rows show destination name without exposing its stock.')}</p>
        </div>
        <button className={t.openTransfer} type="button" onClick={() => openCreate()} disabled={!products.length || !destinations.length}>
          <Plus size={17} aria-hidden="true" />
          {tx('نقل بضاعة', 'Transfer Stock')}
        </button>
      </div>

      {isLoading && !data ? <p className={styles.state} role="status">{tx('جارٍ تحميل التحويلات...', 'Loading transfers...')}</p> : null}
      {!isLoading && !error && transfers.length === 0 ? (
        <EmptyState icon={Truck} title={tx('لا توجد تحويلات بعد', 'No transfers yet')} description={tx('أنشئ تحويلًا جديدًا لمتابعة الإرسال والاستلام من هذه الصفحة.', 'Create a transfer to follow dispatch and receipt from this page.')} />
      ) : (
        <div className={t.journeyList}>
          {transfers.map((transfer) => {
            const isSender = transfer.from.id === currentLocation?.id;
            const isReceiver = transfer.to.id === currentLocation?.id;
            const canShip = isSender && transfer.status === 'awaiting_sender';
            const canReceive = isReceiver && ['in_transit', 'shortage'].includes(transfer.status) && transfer.receivable_quantity > 0;
            const canReportFound = isSender && transfer.status === 'shortage' && transfer.outstanding_quantity > 0;
            // The sender cancels only what its own location planned; an admin-directed transfer, which
            // includes every restock allocation, stays the admin's call (16.8).
            const canCancel = isSender && transfer.status === 'awaiting_sender' && !transfer.created_by_admin;
            const busy = busyAction.startsWith(`${transfer.id}:`);
            const unreportedShortage = Math.max(0, transfer.outstanding_quantity - Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity));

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
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'ship')}><Truck size={17} aria-hidden="true" />{tx(`تأكيد إرسال ${quantity(transfer.quantity)}`, `Confirm Dispatch (${quantity(transfer.quantity)})`)}</button>
                      </div>
                    ) : null}
                    {canReceive ? (
                      <div className={`${t.actionBlock} ${t.receiptControls}`}>
                        <div className={t.receiptEntry}>
                          <h4><label htmlFor={`receipt-${transfer.id}`}>{tx('الكمية المستلمة الآن', 'Quantity received now')}</label></h4>
                          <div className={t.receiptQuantity}>
                            <input id={`receipt-${transfer.id}`} aria-label={tx(`الكمية المستلمة الآن ${transfer.reference}`, `Received qty ${transfer.reference}`)} type="number" min="1" max={transfer.receivable_quantity} value={receiptDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setReceiptDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                            <span className={t.remainder}>{tx('باقي محجوز للتحقق:', 'Reserved remaining:')} {quantity(transfer.receivable_quantity)}</span>
                          </div>
                        </div>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'receive')}><Check size={17} aria-hidden="true" />{tx('تأكيد استلام الكمية', 'Confirm Received Qty')}</button>
                      </div>
                    ) : null}
                    {canReportFound ? (
                      <div className={`${t.actionBlock} ${t.receiptControls}`}>
                        <div className={t.receiptEntry}>
                          <h4><label htmlFor={`found-${transfer.id}`}>{tx('الكمية التي عُثر عليها', 'Quantity found')}</label></h4>
                          <div className={t.receiptQuantity}>
                            <input id={`found-${transfer.id}`} aria-label={tx(`الكمية التي عُثر عليها ${transfer.reference}`, `Quantity found ${transfer.reference}`)} type="number" min="1" max={unreportedShortage} value={foundDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setFoundDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                            <span className={t.remainder}>{tx('نقص مفتوح:', 'Open shortage:')} {quantity(unreportedShortage)}</span>
                          </div>
                        </div>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'found')}>{tx('إبلاغ عن كمية وُجدت', 'Report Found Quantity')}</button>
                      </div>
                    ) : null}
                    {!canShip && !canReceive && !canReportFound ? (
                      <p className={t.waiting}>
                        {['received', 'resolved'].includes(transfer.status) ? <CheckCircle2 size={18} aria-hidden="true" /> : transfer.status === 'cancelled' ? <Ban size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}
                        <span>{waitingText(transfer, english)}</span>
                      </p>
                    ) : null}
                    {canCancel ? <button type="button" className={t.reset} disabled={busy} onClick={() => setCancelTarget(transfer)}><Ban size={16} aria-hidden="true" />{tx('إلغاء التحويل', 'Cancel Transfer')}</button> : null}
                  </footer>
                  {transfer.events?.length ? (
                    <details className={styles.history}>
                      <summary>{tx('سجل الحركة', 'Movement history')} ({transfer.events.length})</summary>
                      <ul>{transfer.events.map((event, index) => <li key={`${event.type}:${index}`}><span>{event.actor_name || tx('المستخدم', 'User')}</span><span>{transferEventText(event, english)}</span><time>{transferTime(event.at, english)}</time></li>)}</ul>
                    </details>
                  ) : null}
                </article>
                {notice?.transferId === transfer.id ? <p className={t.notice} role="status"><Check size={17} aria-hidden="true" />{notice.text}</p> : null}
              </div>
            );
          })}
        </div>
      )}
      {notice && !transfers.some((transfer) => transfer.id === notice.transferId) ? <p className={t.notice} role="status"><Check size={17} aria-hidden="true" />{notice.text}</p> : null}

      <section className={styles.balanceSection} aria-label={tx('الأرصدة حسب الصلاحية', 'Balances by permission')}>
        <div className={styles.sectionHeading}>
          <div><h3>{english ? `${currentLocation?.name || 'Your site'} Stock` : `رصيد ${currentLocation?.name || 'موقعك'}`}</h3><p>{tx('المتاح للبيع أو للتحويل يخصم الكمية المحجوزة.', 'Available to sell or transfer excludes the reserved quantity.')}</p></div>
          <Package size={20} aria-hidden="true" />
        </div>
        {isLoading ? <p className={styles.state} role="status">{tx('جارٍ تحميل الأرصدة...', 'Loading balances...')}</p> : balances.length ? (
          <div className={styles.balanceTableWrap}>
            <table className={styles.balanceTable}>
              <thead><tr><th scope="col">{tx('المنتج', 'Product')}</th><th scope="col">{tx('الرصيد الفعلي', 'On hand')}</th><th scope="col">{tx('محجوز', 'Reserved')}</th><th scope="col">{tx('متاح', 'Available')}</th></tr></thead>
              <tbody>{balances.map((balance) => (
                <tr key={`${balance.store_id}:${balance.product_id}`}>
                  <th scope="row">{balance.product_name}</th>
                  <td>{quantity(balance.quantity)}</td>
                  <td>{quantity(balance.reserved_quantity)}</td>
                  <td><strong>{quantity(balance.available_quantity)}</strong></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className={styles.state}>{tx('لا توجد أرصدة مسجلة في هذا الموقع.', 'No balances recorded at this location.')}</p>}
      </section>

      <ConfirmModal
        isOpen={cancelTarget !== null}
        onClose={() => { if (!busyAction) setCancelTarget(null); }}
        onConfirm={confirmCancel}
        title={tx('إلغاء التحويل', 'Cancel Transfer')}
        message={cancelTarget ? tx(`سيُلغى التحويل ${cancelTarget.reference} (${cancelTarget.product_name}، ${quantity(cancelTarget.quantity)}) قبل إرساله، ولن تتحرك أي كمية. لا يمكن التراجع عن الإلغاء.`, `Transfer ${cancelTarget.reference} (${cancelTarget.product_name}, ${quantity(cancelTarget.quantity)}) will be cancelled before dispatch, and no stock will move. This cannot be undone.`) : ''}
        confirmLabel={tx('إلغاء التحويل', 'Cancel Transfer')}
        cancelLabel={tx('تراجع', 'Keep Transfer')}
        loading={Boolean(cancelTarget && busyAction === `${cancelTarget.id}:cancel`)}
      />

      <Modal isOpen={createOpen} onClose={closeCreate} title={tx('نقل بضاعة', 'Transfer Stock')} size="lg" variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')} footer={(
        <div className={t.transferFooter}>
          <span>{tx('الكمية بتنحجز بعد تأكيد المرسل الفعلي.', 'Quantity is reserved after the actual sender confirms.')}</span>
          <button className={t.submitTransfer} type="submit" form="transfer-create-form" aria-busy={busyAction === 'create'} disabled={busyAction === 'create' || !selectedProduct || !selectedDestination || !availableToTransfer || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1 || Number(draft.quantity) > availableToTransfer}>
            {tx('إنشاء تحويل', 'Create Transfer')}
            {english ? <ArrowRight size={17} aria-hidden="true" /> : <ArrowLeft size={17} aria-hidden="true" />}
          </button>
        </div>
      )}>
        <form id="transfer-create-form" className={t.createForm} dir={english ? 'ltr' : 'rtl'} onSubmit={createTransfer}>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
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
              <select value={currentLocation?.id || ''} disabled><option value={currentLocation?.id || ''}>{currentLocation?.name}</option></select>
            </label>
            <label>
              {tx('إلى موقع', 'To location')}
              <select value={selectedDestination?.id || ''} onChange={(event) => updateDraft('destinationId', event.target.value)}>
                {destinations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </label>
          </div>
          <label>
            {tx('الكمية', 'Quantity')}
            <input type="number" min="1" max={availableToTransfer} step="1" value={draft.quantity} onChange={(event) => updateDraft('quantity', event.target.value)} />
          </label>
          <p className={t.transferAvailability}>{english
            ? `Available at ${currentLocation?.name}: ${quantity(availableToTransfer)}. Destination name is shown while its stock remains private.`
            : `المتاح من ${currentLocation?.name}: ${quantity(availableToTransfer)}. اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.`}</p>
          <input type="submit" tabIndex="-1" aria-hidden="true" className={styles.hiddenSubmit} />
        </form>
        {selectedProduct ? <div className={t.modalBalances}><TransferBalances productName={selectedProduct.name} rows={selectedBalances} allLocations={false} english={english} /></div> : null}
      </Modal>
    </section>
  );
}
