// Stores manager's transfers tab, ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983,
// "stores" role) over the real transfer API. Notifications, history, found/lost resolution and the balance table stay.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, CircleAlert, Clock3, Package, Plus, Search, Truck } from 'lucide-react';
import { TransferBalances, TransferRoute, TransferSummary, actualActor, transferStyles as t, useTransferMotion, waitingText } from '../../../../shared/StockTransferParts.jsx';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { describeApiError, fetchStockTransfers, createStockTransfer, performStockTransferAction } from '../../api/adminApi.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { toArabicNum } from '../../utils/formatters.js';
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

function quantity(value) {
  return `${toArabicNum(value)} قطعة`;
}

export default function StockTransfersPage({ navigationOptions = {} }) {
  const { showToast } = useToast();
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
  const matchingProducts = products.filter((product) => `${product.name} ${product.id}`.toLocaleLowerCase().includes(productSearch.trim().toLocaleLowerCase()));
  const productBalances = balances.filter((balance) => balance.product_id === selectedProduct?.id);

  function refresh() {
    setRevision((value) => value + 1);
  }

  function openCreate() {
    const firstAvailableBalance = balances.find((balance) => balance.available_quantity > 0);
    const firstSource = locations.find((location) => location.id === firstAvailableBalance?.store_id) || locations[0];
    const firstProduct = products.find((product) => product.id === firstAvailableBalance?.product_id) || products[0];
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
      setFormError('اختر موقعين مختلفين وكمية لا تتجاوز المتاح في موقع الإرسال.');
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
      showToast({ message: `أُنشئ التحويل ${result.transfer.reference}`, type: 'success' });
      setCreateOpen(false);
      refresh();
    } catch (error) {
      console.error('StockTransfersPage.submitCreate: failed', { status: error?.status, message: error?.message });
      setFormError(error?.status === 422
        ? 'تغيّر الرصيد أو بيانات التحويل غير صالحة. راجع الكمية والوجهة.'
        : describeApiError(error, 'تعذّر إنشاء التحويل.'));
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
      showToast({ message: action === 'ship' ? `تم تأكيد إرسال ${transfer.reference}` : `تم تحديث التحويل ${transfer.reference}`, type: 'success' });
      refresh();
    } catch (error) {
      forgetJourney();
      console.error(`StockTransfersPage.${action}: failed`, { transferId: transfer.id, status: error?.status, message: error?.message });
      setFormError(error?.status === 409 || error?.status === 422
        ? 'تغيّر التحويل أو الرصيد. حدّث الصفحة ثم راجع الكمية.'
        : describeApiError(error, 'تعذّر تحديث التحويل.'));
    } finally {
      setBusyAction('');
    }
  }

  return (
    <section ref={scope} className={t.workspace} aria-labelledby="stock-transfers-heading" data-approved-theme="">
      <header className={t.heading}>
        <div>
          <h2 id="stock-transfers-heading">تحويلات البضاعة</h2>
          <p>كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.</p>
        </div>
      </header>
      <div className={t.roleRow}>
        <span>الموقع الذي تديره</span>
        <strong>كل المواقع والمستودع</strong>
        <span className={t.permission}><CircleAlert size={15} aria-hidden="true" />صلاحية مدير المتاجر: كل الأرصدة</span>
      </div>

      {loadError ? <div className={styles.loadError} role="alert"><span>{describeApiError(loadError, 'تعذّر تحميل التحويلات.')}</span><Button variant="outline" size="sm" onClick={refresh}>إعادة المحاولة</Button></div> : null}
      {formError && !createOpen ? <p className={styles.alert} role="alert">{formError}</p> : null}
      {data?.notifications?.length ? <section className={styles.notifications} aria-label="إشعارات التحويلات"><h2>إشعارات التحويلات</h2><ul>{data.notifications.map((notification, index) => <li key={`${notification.title}:${index}`}><strong>{notification.title}</strong><span>{notification.description}</span></li>)}</ul></section> : null}

      <div className={t.tools}>
        <div>
          <h3>التحويلات</h3>
          <p>الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.</p>
        </div>
        <button className={t.openTransfer} type="button" onClick={openCreate} disabled={!locations.length || !products.length}>
          <Plus size={17} aria-hidden="true" />
          نقل بضاعة
        </button>
      </div>

      {loading && !data ? <p className={styles.state} role="status">جارٍ تحميل التحويلات والأرصدة...</p> : null}
      {transfers.length ? (
        <div className={t.journeyList}>
          {transfers.map((transfer) => {
            const pendingFound = Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity);
            const unclaimedShortage = Math.max(0, transfer.outstanding_quantity - pendingFound);
            const canShip = transfer.from.system_key === 'central-warehouse' && transfer.status === 'awaiting_sender';
            const canReceive = transfer.to.system_key === 'central-warehouse' && ['in_transit', 'shortage'].includes(transfer.status) && transfer.receivable_quantity > 0;
            const canResolveFound = transfer.status === 'shortage' && pendingFound > 0;
            const canResolveLost = transfer.status === 'shortage' && unclaimedShortage > 0;
            const busy = busyAction.startsWith(`${transfer.id}:`);
            const resolution = resolutionDrafts[transfer.id] || {};

            return (
              <div className={t.movementGroup} key={transfer.id}>
                <article id={`dashboard-transfer-${transfer.id}`} tabIndex={-1} className={t.movement} data-status={transfer.status} data-transfer-id={transfer.id} aria-label={`التحويل ${transfer.reference}`}>
                  <TransferSummary transfer={transfer} qty={quantity} />
                  <TransferRoute transfer={transfer} />
                  <footer className={t.movementFooter}>
                    {canShip ? (
                      <div className={t.actionBlock}>
                        <p><strong>إجراء المرسل الفعلي:</strong> {actualActor(transfer.from)} يثبت التسليم. الحجز يصير بعد التأكيد.</p>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'ship', transfer.quantity)}><Truck size={17} aria-hidden="true" />تأكيد إرسال {quantity(transfer.quantity)}</button>
                      </div>
                    ) : null}
                    {canReceive ? (
                      <div className={`${t.actionBlock} ${t.receiptControls}`}>
                        <div className={t.receiptEntry}>
                          <h4><label htmlFor={`admin-receipt-${transfer.id}`}>الكمية المستلمة الآن</label></h4>
                          <div className={t.receiptQuantity}>
                            <input id={`admin-receipt-${transfer.id}`} aria-label={`الكمية المستلمة الآن ${transfer.reference}`} type="number" min="1" max={transfer.receivable_quantity} value={receiptDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setReceiptDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                            <span className={t.remainder}>باقي محجوز للتحقق: {quantity(transfer.receivable_quantity)}</span>
                          </div>
                        </div>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'receipt', receiptDrafts[transfer.id] || 1)}><Check size={17} aria-hidden="true" />تأكيد استلام الكمية</button>
                      </div>
                    ) : null}
                    {canResolveFound ? <div className={styles.actionGroup}><label htmlFor={`admin-found-${transfer.id}`}>الكمية التي أبلغ المرسل عن العثور عليها</label><input id={`admin-found-${transfer.id}`} type="number" min="1" max={pendingFound} value={resolution.found || ''} placeholder={String(pendingFound)} onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], found: event.target.value } }))} /><Button variant="success" loading={busy} onClick={() => runAction(transfer, 'resolve-found', resolution.found || pendingFound)}>اعتماد فك الحجز</Button></div> : null}
                    {canResolveLost ? <div className={styles.actionGroup}><label htmlFor={`admin-lost-${transfer.id}`}>الكمية المفقودة وسببها</label><div className={styles.lostInputs}><input id={`admin-lost-${transfer.id}`} type="number" min="1" max={unclaimedShortage} value={resolution.lost || ''} placeholder="1" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], lost: event.target.value } }))} /><input aria-label={`سبب الفاقد ${transfer.reference}`} type="text" maxLength="2000" value={resolution.reason || ''} placeholder="سبب الفاقد" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], reason: event.target.value } }))} /><Button variant="danger" loading={busy} disabled={!resolution.reason?.trim()} onClick={() => runAction(transfer, 'resolve-lost', resolution.lost || 1, resolution.reason || '')}>تسجيل فاقد</Button></div></div> : null}
                    {!canShip && !canReceive && !canResolveFound && !canResolveLost ? (
                      <p className={t.waiting}>
                        {['received', 'resolved'].includes(transfer.status) ? <CheckCircle2 size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}
                        <span>{waitingText(transfer)}</span>
                      </p>
                    ) : null}
                  </footer>
                  {transfer.events?.length ? <details className={styles.history}><summary>سجل الحركة ({toArabicNum(transfer.events.length)})</summary><ul>{transfer.events.map((event, index) => <li key={`${event.type}:${index}`}><strong>{event.actor_name || 'المستخدم'}</strong><span>{event.type === 'receipt' ? `أكد استلام ${quantity(event.quantity)}` : event.type === 'lost' ? `سجل فاقدًا: ${event.reason || ''}` : event.type === 'found_released' ? `اعتمد فك ${quantity(event.quantity)}` : event.type === 'found_reported' ? `أبلغ عن العثور على ${quantity(event.quantity)}` : event.type === 'shipped' ? 'أكد الإرسال' : 'أنشأ التحويل'}</span><time>{event.at ? new Date(event.at).toLocaleString('ar-SY') : ''}</time></li>)}</ul></details> : null}
                </article>
              </div>
            );
          })}
        </div>
      ) : !loading && !loadError ? <EmptyState icon={Truck} title="لا توجد تحويلات بعد" description="أنشئ تحويلًا لمتابعة حركة المخزون بين المواقع." /> : null}

      <details className={styles.balanceDetails}>
        <summary>عرض أرصدة المواقع</summary>
        <div className={styles.tableWrap}><table><thead><tr><th>الموقع</th><th>المنتج</th><th>فعلي</th><th>محجوز</th><th>متاح</th></tr></thead><tbody>{balances.map((balance) => <tr key={`${balance.store_id}:${balance.product_id}`}><th scope="row">{balance.store_name}</th><td>{balance.product_name}</td><td>{quantity(balance.quantity)}</td><td>{quantity(balance.reserved_quantity)}</td><td><strong>{quantity(balance.available_quantity)}</strong></td></tr>)}</tbody></table></div>
      </details>

      <Modal isOpen={createOpen} onClose={() => { if (busyAction) return; setCreateOpen(false); setProductSearch(''); }} title="نقل بضاعة" size="lg" variant="approved-restock" footer={(
        <div className={t.transferFooter}>
          <span>الكمية بتنحجز بعد تأكيد المرسل الفعلي.</span>
          <button className={t.submitTransfer} type="submit" form="admin-transfer-form" aria-busy={busyAction === 'create'} disabled={busyAction === 'create' || !available || !sourceLocation || !destinationLocation || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1 || Number(draft.quantity) > available}>
            إنشاء تحويل
            <ArrowLeft size={17} aria-hidden="true" />
          </button>
        </div>
      )}>
        <form id="admin-transfer-form" className={t.createForm} dir="rtl" onSubmit={submitCreate}>
          {formError ? <p className={styles.alert} role="alert">{formError}</p> : null}
          <div className={t.productPicker}>
            <label htmlFor="transfer-product-search">ابحث عن الصنف بالاسم أو الرقم</label>
            <div className={t.productSearch}>
              <Search size={18} aria-hidden="true" />
              <input id="transfer-product-search" type="search" placeholder="مثال: صندوق موزاييك أو رقم الصنف" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} autoComplete="off" />
            </div>
            {productSearch.trim() ? (
              <div className={t.productResults} role="listbox" aria-label="نتائج البحث عن الأصناف">
                {matchingProducts.map((product) => (
                  <button key={product.id} type="button" role="option" aria-selected={selectedProduct?.id === product.id} onClick={() => { updateDraft('productId', String(product.id)); setProductSearch(''); }}>
                    <ProductPhoto product={product} />
                    <span><strong>{product.name}</strong><small>{product.id}</small></span>
                    {selectedProduct?.id === product.id ? <Check size={17} aria-hidden="true" /> : null}
                  </button>
                ))}
                {!matchingProducts.length ? <p>ما لقينا صنف بهالاسم أو الرقم.</p> : null}
              </div>
            ) : null}
            {selectedProduct ? (
              <div className={t.selectedProduct}>
                <ProductPhoto key={selectedProduct.id} product={selectedProduct} />
                <span><strong>{selectedProduct.name}</strong><small>{selectedProduct.id}</small></span>
                <Check size={17} aria-hidden="true" />
              </div>
            ) : null}
          </div>
          <div className={t.transferFields}>
            <label>
              من موقع
              <select value={sourceLocation?.id || ''} onChange={(event) => updateDraft('sourceId', event.target.value)}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
            </label>
            <label>
              إلى موقع
              <select value={destinationLocation?.id || ''} onChange={(event) => updateDraft('destinationId', event.target.value)}>{destinationOptions.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
            </label>
          </div>
          <label>
            الكمية
            <input type="number" min="1" max={available} step="1" value={draft.quantity} onChange={(event) => updateDraft('quantity', event.target.value)} />
          </label>
          <p className={t.transferAvailability}>المتاح من {sourceLocation?.name || 'المصدر'}: {quantity(available)}. اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.</p>
        </form>
        {selectedProduct ? <div className={t.modalBalances}><TransferBalances productName={selectedProduct.name} rows={productBalances} allLocations qty={quantity} /></div> : null}
      </Modal>
    </section>
  );
}
