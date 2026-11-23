import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Clock3, Package, Plus, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toArabicNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import styles from './StockTransfersPage.module.css';

const STATUS = {
  awaiting_sender: { label: 'بانتظار تأكيد المرسل', tone: 'waiting' },
  in_transit: { label: 'بالطريق', tone: 'moving' },
  shortage: { label: 'نقص قيد التحقق', tone: 'attention' },
  received: { label: 'اكتمل الاستلام', tone: 'complete' },
  resolved: { label: 'أُغلقت المتابعة', tone: 'complete' },
};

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

export default function StockTransfersPage({ navigationOptions = {}, embedded = false }) {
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
      setNotice(`أُنشئ التحويل ${result.transfer.reference}. المرسل الفعلي يؤكد الإرسال قبل حجز الكمية.`);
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
        await request('shipTransfer', transfer.id, actionKey());
        setNotice(`تأكد إرسال ${transfer.reference}. الكمية بقيت محجوزة خارج المتاح للبيع.`);
      } else if (action === 'receive') {
        const count = Number(receiptDrafts[transfer.id] || 1);
        if (!Number.isInteger(count) || count < 1 || count > transfer.receivable_quantity) {
          setActionError('أدخل كمية صحيحة لا تتجاوز الكمية التي لم تُستلم بعد.');
          return;
        }
        await request('receiveTransfer', transfer.id, count, actionKey());
        setReceiptDrafts((current) => ({ ...current, [transfer.id]: '' }));
        setNotice(`سُجل استلام ${quantity(count)} من ${transfer.reference}.`);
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
        setNotice(`أُبلغ عن العثور على ${quantity(count)}. يعتمد المشرف فك حجزها.`);
      }
      refresh();
    } catch (requestError) {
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

  return (
    <section className={styles.page} aria-labelledby="transfers-heading">
      <header className={styles.header}>
        <div>
          {embedded ? <h2 id="transfers-heading">تحويلات البضاعة</h2> : <h1 id="transfers-heading">تحويلات البضاعة</h1>}
          <p>كل إرسال يبقى محجوزًا حتى يعدّ المستلم الكمية ويؤكدها.</p>
        </div>
        <Button icon={Plus} onClick={openCreate} disabled={!products.length || !destinations.length}>
          نقل بضاعة
        </Button>
      </header>

      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
      {error ? <div className={styles.loadError} role="alert"><span>تعذّر تحميل التحويلات والأرصدة.</span><Button variant="outline" size="sm" onClick={refresh}>إعادة المحاولة</Button></div> : null}
      {actionError && !createOpen ? <p className={styles.error} role="alert">{actionError}</p> : null}

      {notifications.length ? (
        <section className={styles.notifications} aria-label="إشعارات التحويلات">
          <h3>إشعارات التحويلات</h3>
          <ul>{notifications.map((notification, index) => <li key={`${notification.title}:${index}`}><strong>{notification.title}</strong><span>{notification.description}</span></li>)}</ul>
        </section>
      ) : null}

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

      <div className={styles.listHeading}>
        <div><h3>الوارد والصادر</h3><p>{isOnlineManager ? 'تظهر التحويلات التي تمس مخزون الأونلاين.' : 'تظهر التحويلات التي تمس موقعك فقط.'}</p></div>
        <span className={styles.locationTag}>{currentLocation?.name}</span>
      </div>

      {isLoading && !data ? <p className={styles.state} role="status">جارٍ تحميل التحويلات...</p> : null}
      {!isLoading && !error && transfers.length === 0 ? (
        <EmptyState icon={Truck} title="لا توجد تحويلات بعد" description="أنشئ تحويلًا جديدًا لمتابعة الإرسال والاستلام من هذه الصفحة." />
      ) : (
        <div className={styles.transfers}>
          {transfers.map((transfer) => {
            const status = STATUS[transfer.status] || STATUS.awaiting_sender;
            const isSender = transfer.from.id === currentLocation?.id;
            const isReceiver = transfer.to.id === currentLocation?.id;
            const canShip = isSender && transfer.status === 'awaiting_sender';
            const canReceive = isReceiver && ['in_transit', 'shortage'].includes(transfer.status) && transfer.receivable_quantity > 0;
            const canReportFound = isSender && transfer.status === 'shortage' && transfer.outstanding_quantity > 0;
            const receiptValue = receiptDrafts[transfer.id] || '';
            const foundValue = foundDrafts[transfer.id] || '';
            const busy = busyAction.startsWith(`${transfer.id}:`);

            return (
              <article id={`dashboard-transfer-${transfer.id}`} tabIndex={-1} className={styles.transfer} key={transfer.id} data-status={transfer.status} aria-label={`التحويل ${transfer.reference}`}>
                <header className={styles.transferHeader}>
                  <div className={styles.productTitle}><span className={styles.productIcon}><Package size={21} /></span><div><h4>{transfer.product_name}</h4><p>{transfer.reference} · {quantity(transfer.quantity)} · وصل {quantity(transfer.received_quantity)}</p></div></div>
                  <span className={`${styles.status} ${styles[status.tone]}`}>{status.label}</span>
                </header>

                <div className={styles.route} aria-label={`مسار ${transfer.product_name}`}>
                  <div className={`${styles.stop} ${isSender ? styles.currentStop : ''}`}><ArrowUpRight size={18} aria-hidden="true"/><span><strong>{transfer.from.name}</strong><small>{isSender ? 'موقعك' : 'المرسل'}</small></span></div>
                  <span className={styles.routeLine} aria-hidden="true" />
                  <div className={`${styles.stop} ${isReceiver ? styles.currentStop : ''}`}><ArrowDownLeft size={18} aria-hidden="true"/><span><strong>{transfer.to.name}</strong><small>{isReceiver ? 'موقعك' : 'المستلم'}</small></span></div>
                </div>

                {transfer.status === 'shortage' ? (
                  <p className={styles.shortage}>وصل {quantity(transfer.received_quantity)}، والمتبقي {quantity(transfer.outstanding_quantity)} قيد التحقق ومحجوز عن البيع.</p>
                ) : null}

                <div className={styles.transferActions}>
                  {canShip ? <Button icon={Truck} loading={busy} onClick={() => runAction(transfer, 'ship')}>تأكيد إرسال {quantity(transfer.quantity)}</Button> : null}
                  {canReceive ? (
                    <div className={styles.inlineAction}>
                      <label htmlFor={`receipt-${transfer.id}`}>الكمية المستلمة الآن</label>
                      <input id={`receipt-${transfer.id}`} aria-label={`الكمية المستلمة الآن ${transfer.reference}`} type="number" min="1" max={transfer.receivable_quantity} value={receiptValue} placeholder="1" onChange={(event) => setReceiptDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                      <Button icon={Check} loading={busy} onClick={() => runAction(transfer, 'receive')}>تأكيد الاستلام</Button>
                    </div>
                  ) : null}
                  {canReportFound ? (
                    <div className={styles.inlineAction}>
                      <label htmlFor={`found-${transfer.id}`}>الكمية التي عُثر عليها</label>
                      <input id={`found-${transfer.id}`} aria-label={`الكمية التي عُثر عليها ${transfer.reference}`} type="number" min="1" max={Math.max(0, transfer.outstanding_quantity - Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity))} value={foundValue} placeholder="1" onChange={(event) => setFoundDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} />
                      <Button variant="outline" loading={busy} onClick={() => runAction(transfer, 'found')}>إبلاغ عن كمية وُجدت</Button>
                    </div>
                  ) : null}
                  {!canShip && !canReceive && !canReportFound ? (
                    <p className={styles.waiting}><Clock3 size={16} aria-hidden="true" />{transfer.status === 'awaiting_sender' ? `بانتظار ${transfer.from.name} لتأكيد الإرسال.` : transfer.status === 'in_transit' ? `بانتظار ${transfer.to.name} لعدّ الشحنة.` : transfer.status === 'shortage' ? 'تحتاج الكمية المتبقية إلى متابعة المشرف أو المستلم.' : 'اكتمل هذا التحويل.'}</p>
                  ) : null}
                </div>

                {transfer.events?.length ? (
                  <details className={styles.history}>
                    <summary>سجل الحركة ({toArabicNum(transfer.events.length)})</summary>
                    <ul>{transfer.events.map((event, index) => <li key={`${event.type}:${index}`}><span>{event.actor_name || 'المستخدم'}</span><span>{event.type === 'shipped' ? 'أكد الإرسال' : event.type === 'receipt' ? `أكد استلام ${quantity(event.quantity)}` : event.type === 'found_reported' ? `أبلغ عن العثور على ${quantity(event.quantity)}` : event.type === 'found_released' ? `اعتمد فك ${quantity(event.quantity)}` : event.type === 'lost' ? `سجل فاقدًا: ${event.reason || ''}` : 'أنشأ التحويل'}</span><time>{displayTime(event.at)}</time></li>)}</ul>
                  </details>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <Modal isOpen={createOpen} onClose={closeCreate} title="نقل بضاعة" size="md" footer={(
        <div className={styles.modalFooter}>
          <p>يُحجز المخزون بعد تأكيد المرسل الفعلي.</p>
          <Button type="submit" form="transfer-create-form" loading={busyAction === 'create'} disabled={!selectedProduct || !selectedDestination || !availableToTransfer || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1 || Number(draft.quantity) > availableToTransfer}>إنشاء تحويل</Button>
        </div>
      )}>
        <form id="transfer-create-form" className={styles.form} onSubmit={createTransfer}>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
          <label htmlFor="transfer-product-search">ابحث عن المنتج</label>
          <input id="transfer-product-search" type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="الاسم أو رقم المنتج" autoComplete="off" />
          {productSearch.trim() ? <div className={styles.productResults} aria-label="نتائج البحث عن الأصناف">
            {matchingProducts.map((product) => <button key={product.id} type="button" aria-pressed={selectedProduct?.id === product.id} onClick={() => { updateDraft('productId', String(product.id)); setProductSearch(''); }}>
              <ProductPhoto product={product} />
              <span><strong>{product.name}</strong><small>{product.id}</small></span>
            </button>)}
            {!matchingProducts.length ? <p className={styles.state}>لا توجد منتجات تطابق البحث.</p> : null}
          </div> : null}
          {selectedProduct ? <div className={styles.selectedProduct}>
            <ProductPhoto key={selectedProduct.id} product={selectedProduct} />
            <span><strong>{selectedProduct.name}</strong><small>{selectedProduct.id}</small></span><Check size={18} aria-hidden="true" />
          </div> : null}
          <label htmlFor="transfer-destination">إلى موقع</label>
          <select id="transfer-destination" aria-label="وجهة التحويل" value={selectedDestination?.id || ''} onChange={(event) => updateDraft('destinationId', event.target.value)}>
            {destinations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
          <label htmlFor="transfer-quantity">الكمية</label>
          <input id="transfer-quantity" aria-label="كمية التحويل" type="number" min="1" max={availableToTransfer} step="1" value={draft.quantity} onChange={(event) => updateDraft('quantity', event.target.value)} />
          <p className={styles.availability}>المتاح في {currentLocation?.name}: <strong>{quantity(availableToTransfer)}</strong>. رصيد الوجهة غير ظاهر لصلاحيتك.</p>
          <input type="submit" tabIndex="-1" aria-hidden="true" className={styles.hiddenSubmit} />
        </form>
      </Modal>
    </section>
  );
}
