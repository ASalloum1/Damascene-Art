import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Clock3, Package, Plus, Truck } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { describeApiError, fetchStockTransfers, createStockTransfer, performStockTransferAction } from '../../api/adminApi.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { toArabicNum } from '../../utils/formatters.js';
import { focusDashboardRecord } from '../../utils/dashboardNavigation.js';
import styles from './StockTransfers.module.css';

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
  const balances = data?.balances || [];
  const sourceLocation = locations.find((location) => String(location.id) === String(draft.sourceId));
  const destinationOptions = locations.filter((location) => location.id !== sourceLocation?.id);
  const destinationLocation = destinationOptions.find((location) => String(location.id) === String(draft.destinationId));
  const selectedProduct = products.find((product) => String(product.id) === String(draft.productId)) || products[0];
  const sourceBalance = balances.find((balance) => balance.store_id === sourceLocation?.id && balance.product_id === selectedProduct?.id);
  const available = Number(sourceBalance?.available_quantity || 0);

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
      await performStockTransferAction(transfer.id, action, body);
      showToast({ message: action === 'ship' ? `تم تأكيد إرسال ${transfer.reference}` : `تم تحديث التحويل ${transfer.reference}`, type: 'success' });
      refresh();
    } catch (error) {
      console.error(`StockTransfersPage.${action}: failed`, { transferId: transfer.id, status: error?.status, message: error?.message });
      setFormError(error?.status === 409 || error?.status === 422
        ? 'تغيّر التحويل أو الرصيد. حدّث الصفحة ثم راجع الكمية.'
        : describeApiError(error, 'تعذّر تحديث التحويل.'));
    } finally {
      setBusyAction('');
    }
  }

  return (
    <section className={styles.page} aria-labelledby="stock-transfers-heading">
      <header className={styles.header}>
        <div><h1 id="stock-transfers-heading">تحويلات البضاعة</h1><p>تابع الشحنات بين الفروع والمستودع، واعتمد نتائج التحقق من الكميات.</p></div>
        <Button icon={Plus} onClick={openCreate} disabled={!locations.length || !products.length}>نقل بضاعة</Button>
      </header>

      {loadError ? <div className={styles.loadError} role="alert"><span>{describeApiError(loadError, 'تعذّر تحميل التحويلات.')}</span><Button variant="outline" size="sm" onClick={refresh}>إعادة المحاولة</Button></div> : null}
      {formError && !createOpen ? <p className={styles.alert} role="alert">{formError}</p> : null}
      {loading && !data ? <p className={styles.state} role="status">جارٍ تحميل التحويلات والأرصدة...</p> : null}
      {data?.notifications?.length ? <section className={styles.notifications} aria-label="إشعارات التحويلات"><h2>إشعارات التحويلات</h2><ul>{data.notifications.map((notification, index) => <li key={`${notification.title}:${index}`}><strong>{notification.title}</strong><span>{notification.description}</span></li>)}</ul></section> : null}

      {transfers.length ? (
        <div className={styles.transfers}>
          {transfers.map((transfer) => {
            const status = STATUS[transfer.status] || STATUS.awaiting_sender;
            const pendingFound = Math.max(0, transfer.found_reported_quantity - transfer.found_resolved_quantity);
            const unclaimedShortage = Math.max(0, transfer.outstanding_quantity - pendingFound);
            const canShip = transfer.from.system_key === 'central-warehouse' && transfer.status === 'awaiting_sender';
            const canReceive = transfer.to.system_key === 'central-warehouse' && ['in_transit', 'shortage'].includes(transfer.status) && transfer.receivable_quantity > 0;
            const busy = busyAction.startsWith(`${transfer.id}:`);
            const resolution = resolutionDrafts[transfer.id] || {};

            return (
              <article id={`dashboard-transfer-${transfer.id}`} tabIndex={-1} className={styles.transfer} key={transfer.id} data-status={transfer.status} aria-label={`التحويل ${transfer.reference}`}>
                <header className={styles.transferHeader}>
                  <div className={styles.productTitle}><span className={styles.productIcon}><Package size={20} /></span><div><h2>{transfer.product_name}</h2><p>{transfer.reference} · من {transfer.from.name} إلى {transfer.to.name}</p></div></div>
                  <span className={`${styles.status} ${styles[status.tone]}`}>{status.label}</span>
                </header>
                <div className={styles.route} aria-label={`مسار ${transfer.product_name}`}>
                  <div className={`${styles.stop} ${transfer.status === 'awaiting_sender' ? styles.current : ''}`}><ArrowUpRight size={18} /><span><strong>{transfer.from.name}</strong><small>المرسل</small></span></div>
                  <span className={styles.routeLine} />
                  <div className={`${styles.stop} ${['in_transit', 'shortage'].includes(transfer.status) ? styles.current : ''}`}><Truck size={18} /><span><strong>النقل</strong><small>{transfer.status === 'awaiting_sender' ? 'بانتظار الإرسال' : transfer.status === 'in_transit' ? 'الكمية محجوزة' : transfer.status === 'shortage' ? 'المتبقي قيد التحقق' : 'اكتمل'}</small></span></div>
                  <span className={styles.routeLine} />
                  <div className={`${styles.stop} ${transfer.status === 'received' || transfer.status === 'resolved' ? styles.current : ''}`}><ArrowDownLeft size={18} /><span><strong>{transfer.to.name}</strong><small>المستلم</small></span></div>
                </div>
                <p className={styles.quantitySummary}>أُرسل {quantity(transfer.quantity)} · وصل {quantity(transfer.received_quantity)} · المتبقي {quantity(transfer.outstanding_quantity)}</p>
                {transfer.status === 'shortage' ? <p className={styles.shortage}>النقص قيد التحقق. الكمية المتبقية ما زالت محجوزة عن البيع.</p> : null}
                <div className={styles.actions}>
                  {canShip ? <Button icon={Truck} loading={busy} onClick={() => runAction(transfer, 'ship', transfer.quantity)}>تأكيد إرسال {quantity(transfer.quantity)}</Button> : null}
                  {canReceive ? <div className={styles.actionGroup}><label htmlFor={`admin-receipt-${transfer.id}`}>الكمية المستلمة الآن</label><input id={`admin-receipt-${transfer.id}`} aria-label={`الكمية المستلمة الآن ${transfer.reference}`} type="number" min="1" max={transfer.receivable_quantity} value={receiptDrafts[transfer.id] || ''} placeholder="1" onChange={(event) => setReceiptDrafts((current) => ({ ...current, [transfer.id]: event.target.value }))} /><Button icon={Check} loading={busy} onClick={() => runAction(transfer, 'receipt', receiptDrafts[transfer.id] || 1)}>تأكيد الاستلام</Button></div> : null}
                  {transfer.status === 'shortage' && pendingFound > 0 ? <div className={styles.actionGroup}><label htmlFor={`admin-found-${transfer.id}`}>الكمية التي أبلغ المرسل عن العثور عليها</label><input id={`admin-found-${transfer.id}`} type="number" min="1" max={pendingFound} value={resolution.found || ''} placeholder={String(pendingFound)} onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], found: event.target.value } }))} /><Button variant="success" loading={busy} onClick={() => runAction(transfer, 'resolve-found', resolution.found || pendingFound)}>اعتماد فك الحجز</Button></div> : null}
                  {transfer.status === 'shortage' && unclaimedShortage > 0 ? <div className={styles.actionGroup}><label htmlFor={`admin-lost-${transfer.id}`}>الكمية المفقودة وسببها</label><div className={styles.lostInputs}><input id={`admin-lost-${transfer.id}`} type="number" min="1" max={unclaimedShortage} value={resolution.lost || ''} placeholder="1" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], lost: event.target.value } }))} /><input aria-label={`سبب الفاقد ${transfer.reference}`} type="text" maxLength="2000" value={resolution.reason || ''} placeholder="سبب الفاقد" onChange={(event) => setResolutionDrafts((current) => ({ ...current, [transfer.id]: { ...current[transfer.id], reason: event.target.value } }))} /><Button variant="danger" loading={busy} disabled={!resolution.reason?.trim()} onClick={() => runAction(transfer, 'resolve-lost', resolution.lost || 1, resolution.reason || '')}>تسجيل فاقد</Button></div></div> : null}
                  {!canShip && !canReceive && transfer.status === 'awaiting_sender' ? <p className={styles.waiting}><Clock3 size={16} />بانتظار {transfer.from.name} لتأكيد الإرسال.</p> : null}
                  {!canShip && !canReceive && transfer.status === 'in_transit' ? <p className={styles.waiting}><Clock3 size={16} />بانتظار {transfer.to.name} لعدّ الشحنة.</p> : null}
                  {['received', 'resolved'].includes(transfer.status) ? <p className={styles.waiting}><Check size={16} />اكتمل هذا التحويل.</p> : null}
                </div>
                {transfer.events?.length ? <details className={styles.history}><summary>سجل الحركة ({toArabicNum(transfer.events.length)})</summary><ul>{transfer.events.map((event, index) => <li key={`${event.type}:${index}`}><strong>{event.actor_name || 'المستخدم'}</strong><span>{event.type === 'receipt' ? `أكد استلام ${quantity(event.quantity)}` : event.type === 'lost' ? `سجل فاقدًا: ${event.reason || ''}` : event.type === 'found_released' ? `اعتمد فك ${quantity(event.quantity)}` : event.type === 'found_reported' ? `أبلغ عن العثور على ${quantity(event.quantity)}` : event.type === 'shipped' ? 'أكد الإرسال' : 'أنشأ التحويل'}</span><time>{event.at ? new Date(event.at).toLocaleString('ar-SY') : ''}</time></li>)}</ul></details> : null}
              </article>
            );
          })}
        </div>
      ) : !loading && !loadError ? <EmptyState icon={Truck} title="لا توجد تحويلات بعد" description="أنشئ تحويلًا لمتابعة حركة المخزون بين المواقع." /> : null}

      <details className={styles.balanceDetails}>
        <summary>عرض أرصدة المواقع</summary>
        <div className={styles.tableWrap}><table><thead><tr><th>الموقع</th><th>المنتج</th><th>فعلي</th><th>محجوز</th><th>متاح</th></tr></thead><tbody>{balances.map((balance) => <tr key={`${balance.store_id}:${balance.product_id}`}><th scope="row">{balance.store_name}</th><td>{balance.product_name}</td><td>{quantity(balance.quantity)}</td><td>{quantity(balance.reserved_quantity)}</td><td><strong>{quantity(balance.available_quantity)}</strong></td></tr>)}</tbody></table></div>
      </details>

      <Modal isOpen={createOpen} onClose={() => !busyAction && setCreateOpen(false)} title="نقل بضاعة" size="md" footer={<div className={styles.modalFooter}><p>يؤكد المرسل الفعلي الإرسال؛ يبقى المخزون محجوزًا حتى تأكيد الاستلام.</p><Button type="submit" form="admin-transfer-form" loading={busyAction === 'create'} disabled={!available || !sourceLocation || !destinationLocation || !Number.isInteger(Number(draft.quantity)) || Number(draft.quantity) < 1 || Number(draft.quantity) > available}>إنشاء تحويل</Button></div>}>
        <form id="admin-transfer-form" className={styles.form} onSubmit={submitCreate}>
          {formError ? <p className={styles.alert} role="alert">{formError}</p> : null}
          <label htmlFor="transfer-source">من موقع</label><select id="transfer-source" aria-label="مصدر التحويل" value={sourceLocation?.id || ''} onChange={(event) => updateDraft('sourceId', event.target.value)}>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
          <label htmlFor="transfer-destination">إلى موقع</label><select id="transfer-destination" aria-label="وجهة التحويل" value={destinationLocation?.id || ''} onChange={(event) => updateDraft('destinationId', event.target.value)}>{destinationOptions.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
          <label htmlFor="transfer-product">المنتج</label><select id="transfer-product" aria-label="المنتج" value={selectedProduct?.id || ''} onChange={(event) => updateDraft('productId', event.target.value)}>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
          <label htmlFor="transfer-quantity">الكمية</label><input id="transfer-quantity" aria-label="كمية التحويل" type="number" min="1" max={available} value={draft.quantity} onChange={(event) => updateDraft('quantity', event.target.value)} />
          <p className={styles.available}>المتاح في {sourceLocation?.name || 'المصدر'}: <strong>{quantity(available)}</strong></p>
        </form>
      </Modal>
    </section>
  );
}
