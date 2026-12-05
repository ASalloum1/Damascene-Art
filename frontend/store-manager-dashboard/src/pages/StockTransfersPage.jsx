// Transfers tab ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983) over the real
// transfer API. Notifications, movement history, found-stock reports and the balance table stay as working extras.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, CircleAlert, Clock3, Package, Plus, Search, Truck } from 'lucide-react';
import { TransferBalances, TransferRoute, TransferSummary, actualActor, transferStyles as t, useTransferMotion, waitingText } from '../../../shared/StockTransferParts.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toArabicNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import styles from './StockTransfersPage.module.css';

function actionKey() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function quantity(value) {
  return `${toArabicNum(value)} قطعة`;
}

function displayTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ar-SY', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function transferSort(left, right) {
  return (right.id || 0) - (left.id || 0);
}

function ProductPhoto({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> : <Package size={24} aria-hidden="true" />;
}

export default function StockTransfersPage({ navigationOptions = {} }) {
  const { user } = useAuth();
  const { request } = useStoreManager();
  const { data, error, isLoading, refresh } = useStoreResource('transfers');
  const [createOpen, setCreateOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [draft, setDraft] = useState({ productId: '', destinationId: '', quantity: '1' });
  const [receiptDrafts, setReceiptDrafts] = useState({});
  const [foundDrafts, setFoundDrafts] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState('');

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
    `${product.name} ${product.id}`.toLocaleLowerCase().includes(productSearch.trim().toLocaleLowerCase())
  ));
  const selectedProduct = products.find((product) => String(product.id) === String(draft.productId)) || products[0];
  const selectedBalance = selectedProduct ? productBalances.get(selectedProduct.id) : null;
  const availableToTransfer = Number(selectedBalance?.available_quantity || 0);
  const selectedDestination = destinations.find((location) => String(location.id) === String(draft.destinationId));
  const isOnlineManager = user?.role === 'online-manager';

  function closeCreate() {
    if (busyAction === 'create') return;
    setCreateOpen(false);
    setProductSearch('');
    setActionError('');
  }

  function openCreate() {
    setDraft({
      productId: String(products[0]?.id || ''),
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
      setActionError('أدخل منتجًا ووجهة وكمية لا تتجاوز المتاح في موقعك.');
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
      setNotice({ text: `أُنشئ التحويل ${result.transfer.reference}. المرسل الفعلي يؤكد الإرسال قبل حجز الكمية.`, transferId: result.transfer.id });
      setCreateOpen(false);
      setProductSearch('');
      refresh();
    } catch (requestError) {
      console.error('StockTransfersPage.createTransfer: request failed', {
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError(requestError?.status === 422
        ? 'تغيّر الرصيد أو بيانات التحويل غير صالحة. راجع الكمية والوجهة.'
        : 'تعذّر إنشاء التحويل. أعد المحاولة.');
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
        setNotice({ text: `تأكد إرسال ${transfer.reference}. الكمية بقيت محجوزة خارج المتاح للبيع.`, transferId: transfer.id });
      } else if (action === 'receive') {
        const count = Number(receiptDrafts[transfer.id] || 1);
        if (!Number.isInteger(count) || count < 1 || count > transfer.receivable_quantity) {
          setActionError('أدخل كمية صحيحة لا تتجاوز الكمية التي لم تُستلم بعد.');
          return;
        }
        captureJourney(transfer.id);
        await request('receiveTransfer', transfer.id, count, actionKey());
        setReceiptDrafts((current) => ({ ...current, [transfer.id]: '' }));
        setNotice({ text: `سُجل استلام ${quantity(count)} من ${transfer.reference}.`, transferId: transfer.id });
      } else if (action === 'found') {
        const count = Number(foundDrafts[transfer.id] || 1);
        const pendingFound = Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity);
        const unreported = Math.max(0, transfer.outstanding_quantity - pendingFound);
        if (!Number.isInteger(count) || count < 1 || count > unreported) {
          setActionError('أدخل كمية صحيحة لا تتجاوز النقص المفتوح.');
          return;
        }
        await request('reportFoundTransfer', transfer.id, count, actionKey());
        setFoundDrafts((current) => ({ ...current, [transfer.id]: '' }));
        setNotice({ text: `أُبلغ عن العثور على ${quantity(count)}. يعتمد المشرف فك حجزها.`, transferId: transfer.id });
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
        ? 'تغيّر التحويل أو الرصيد. حدّث الصفحة وراجع الكمية.'
        : 'تعذّر تحديث التحويل. أعد المحاولة.');
    } finally {
      setBusyAction('');
    }
  }

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setActionError('');
  }

  const selectedBalances = selectedBalance ? [{ ...selectedBalance, store_name: currentLocation?.name }] : [];

  return (
    <section ref={scope} className={t.workspace} aria-labelledby="transfers-heading" data-approved-theme="">
      <header className={t.heading}>
        <div>
          <h2 id="transfers-heading">تحويلات البضاعة</h2>
          <p>كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.</p>
        </div>
      </header>
      <div className={t.roleRow}>
        <span>الموقع الذي تديره</span>
        <strong>{currentLocation?.name}</strong>
        <span className={t.permission}><CircleAlert size={15} aria-hidden="true" />ما بتشوف إلا رصيد موقعك</span>
      </div>

      {error ? <div className={styles.loadError} role="alert"><span>تعذّر تحميل التحويلات والأرصدة.</span><button type="button" className={t.reset} onClick={refresh}>إعادة المحاولة</button></div> : null}
      {actionError && !createOpen ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {notifications.length ? (
        <section className={styles.notifications} aria-label="إشعارات التحويلات">
          <h3>إشعارات التحويلات</h3>
          <ul>{notifications.map((notification, index) => <li key={`${notification.title}:${index}`}><strong>{notification.title}</strong><span>{notification.description}</span></li>)}</ul>
        </section>
      ) : null}

      <div className={t.tools}>
        <div>
          <h3>التحويلات</h3>
          <p>{isOnlineManager ? 'تظهر التحويلات التي تمس مخزون الأونلاين، مع اسم الوجهة من دون كشف رصيدها.' : 'الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.'}</p>
        </div>
        <button className={t.openTransfer} type="button" onClick={openCreate} disabled={!products.length || !destinations.length}>
          <Plus size={17} aria-hidden="true" />
          نقل بضاعة
        </button>
      </div>

      {isLoading && !data ? <p className={styles.state} role="status">جارٍ تحميل التحويلات...</p> : null}
      {!isLoading && !error && transfers.length === 0 ? (
        <EmptyState icon={Truck} title="لا توجد تحويلات بعد" description="أنشئ تحويلًا جديدًا لمتابعة الإرسال والاستلام من هذه الصفحة." />
      ) : (
        <div className={t.journeyList}>
          {transfers.map((transfer) => {
            const isSender = transfer.from.id === currentLocation?.id;
            const isReceiver = transfer.to.id === currentLocation?.id;
            const canShip = isSender && transfer.status === 'awaiting_sender';
            const canReceive = isReceiver && ['in_transit', 'shortage'].includes(transfer.status) && transfer.receivable_quantity > 0;
            const canReportFound = isSender && transfer.status === 'shortage' && transfer.outstanding_quantity > 0;
            const busy = busyAction.startsWith(`${transfer.id}:`);
            const unreportedShortage = Math.max(0, transfer.outstanding_quantity - Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity));

            return (
              <div className={t.movementGroup} key={transfer.id}>
                <article id={`dashboard-transfer-${transfer.id}`} tabIndex={-1} className={t.movement} data-status={transfer.status} data-transfer-id={transfer.id} aria-label={`التحويل ${transfer.reference}`}>
                  <TransferSummary transfer={transfer} qty={quantity} />
                  <TransferRoute transfer={transfer} />
                  <footer className={t.movementFooter}>
                    {canShip ? (
                      <div className={t.actionBlock}>
                        <p><strong>إجراء المرسل الفعلي:</strong> {actualActor(transfer.from)} يثبت التسليم. الحجز يصير بعد التأكيد.</p>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'ship')}><Truck size={17} aria-hidden="true" />تأكيد إرسال {quantity(transfer.quantity)}</button>
                      </div>
                    ) : null}
                    {canReceive ? (
                      <div className={`${t.actionBlock} ${t.receiptControls}`}>
                        <div className={t.receiptEntry}>
                          <h4><label htmlFor={`receipt-${transfer.id}`}>الكمية المستلمة الآن</label></h4>
                          <div className={t.receiptQuantity}>
                            <input id={`receipt-${transfer.id}`} aria-label={`الكمية المستلمة الآن ${transfer.reference}`} type="number" min="1" max={transfer.receivable_quantity} value={receiptDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setReceiptDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                            <span className={t.remainder}>باقي محجوز للتحقق: {quantity(transfer.receivable_quantity)}</span>
                          </div>
                        </div>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'receive')}><Check size={17} aria-hidden="true" />تأكيد استلام الكمية</button>
                      </div>
                    ) : null}
                    {canReportFound ? (
                      <div className={`${t.actionBlock} ${t.receiptControls}`}>
                        <div className={t.receiptEntry}>
                          <h4><label htmlFor={`found-${transfer.id}`}>الكمية التي عُثر عليها</label></h4>
                          <div className={t.receiptQuantity}>
                            <input id={`found-${transfer.id}`} aria-label={`الكمية التي عُثر عليها ${transfer.reference}`} type="number" min="1" max={unreportedShortage} value={foundDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setFoundDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                            <span className={t.remainder}>نقص مفتوح: {quantity(unreportedShortage)}</span>
                          </div>
                        </div>
                        <button type="button" disabled={busy} aria-busy={busy} onClick={() => runAction(transfer, 'found')}>إبلاغ عن كمية وُجدت</button>
                      </div>
                    ) : null}
                    {!canShip && !canReceive && !canReportFound ? (
                      <p className={t.waiting}>
                        {['received', 'resolved'].includes(transfer.status) ? <CheckCircle2 size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}
                        <span>{waitingText(transfer)}</span>
                      </p>
                    ) : null}
                  </footer>
                  {transfer.events?.length ? (
                    <details className={styles.history}>
                      <summary>سجل الحركة ({toArabicNum(transfer.events.length)})</summary>
                      <ul>{transfer.events.map((event, index) => <li key={`${event.type}:${index}`}><span>{event.actor_name || 'المستخدم'}</span><span>{event.type === 'shipped' ? 'أكد الإرسال' : event.type === 'receipt' ? `أكد استلام ${quantity(event.quantity)}` : event.type === 'found_reported' ? `أبلغ عن العثور على ${quantity(event.quantity)}` : event.type === 'found_released' ? `اعتمد فك ${quantity(event.quantity)}` : event.type === 'lost' ? `سجل فاقدًا: ${event.reason || ''}` : 'أنشأ التحويل'}</span><time>{displayTime(event.at)}</time></li>)}</ul>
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

      <section className={styles.balanceSection} aria-label="الأرصدة حسب الصلاحية">
        <div className={styles.sectionHeading}>
          <div><h3>رصيد {currentLocation?.name || 'موقعك'}</h3><p>المتاح للبيع أو للتحويل يخصم الكمية المحجوزة.</p></div>
          <Package size={20} aria-hidden="true" />
        </div>
        {isLoading ? <p className={styles.state} role="status">جارٍ تحميل الأرصدة...</p> : balances.length ? (
          <div className={styles.balanceTableWrap}>
            <table className={styles.balanceTable}>
              <thead><tr><th scope="col">المنتج</th><th scope="col">الرصيد الفعلي</th><th scope="col">محجوز</th><th scope="col">متاح</th></tr></thead>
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
        ) : <p className={styles.state}>لا توجد أرصدة مسجلة في هذا الموقع.</p>}
      </section>

      <Modal isOpen={createOpen} onClose={closeCreate} title="نقل بضاعة" size="lg" variant="approved-restock" footer={(
        <div className={t.transferFooter}>
          <span>الكمية بتنحجز بعد تأكيد المرسل الفعلي.</span>
          <button className={t.submitTransfer} type="submit" form="transfer-create-form" aria-busy={busyAction === 'create'} disabled={busyAction === 'create' || !selectedProduct || !selectedDestination || !availableToTransfer || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1 || Number(draft.quantity) > availableToTransfer}>
            إنشاء تحويل
            <ArrowLeft size={17} aria-hidden="true" />
          </button>
        </div>
      )}>
        <form id="transfer-create-form" className={t.createForm} dir="rtl" onSubmit={createTransfer}>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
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
              <select value={currentLocation?.id || ''} disabled><option value={currentLocation?.id || ''}>{currentLocation?.name}</option></select>
            </label>
            <label>
              إلى موقع
              <select value={selectedDestination?.id || ''} onChange={(event) => updateDraft('destinationId', event.target.value)}>
                {destinations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </label>
          </div>
          <label>
            الكمية
            <input type="number" min="1" max={availableToTransfer} step="1" value={draft.quantity} onChange={(event) => updateDraft('quantity', event.target.value)} />
          </label>
          <p className={t.transferAvailability}>المتاح من {currentLocation?.name}: {quantity(availableToTransfer)}. اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.</p>
          <input type="submit" tabIndex="-1" aria-hidden="true" className={styles.hiddenSubmit} />
        </form>
        {selectedProduct ? <div className={t.modalBalances}><TransferBalances productName={selectedProduct.name} rows={selectedBalances} allLocations={false} qty={quantity} /></div> : null}
      </Modal>
    </section>
  );
}
