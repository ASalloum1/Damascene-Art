import { useEffect, useMemo, useRef, useState } from 'react';
import { useEcho } from '@laravel/echo-react';
import { AlertTriangle, CheckCircle2, MapPin, PackageCheck, RefreshCw, Truck, XCircle } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import FulfillmentTimeline from '../components/FulfillmentTimeline.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, toLatinNum } from '../utils/formatters.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import styles from './OnlineOrdersPage.module.css';

function statusTone(status) {
  if (['received', 'replaced'].includes(status)) return 'ready';
  if (status === 'shortage' || status.startsWith('cancelled')) return 'attention';
  return 'moving';
}

export default function OnlineOrdersPage({ navigationOptions = {} }) {
  const { request } = useStoreManager();
  const { user } = useAuth();
  const broadcastChannelKey = user?.broadcastChannelKey ?? null;
  const echoReady = ensureStaffEcho(
    user?.id && broadcastChannelKey ? `${user.role || 'store-manager'}:${user.id}:${broadcastChannelKey}` : null,
  );
  const { data, error, isLoading, refresh } = useStoreResource('orders');
  const focusedRef = useRef(null);
  const orders = useMemo(() => data?.orders ?? [], [data?.orders]);
  const [selectedId, setSelectedId] = useState(null);
  const [savingKey, setSavingKey] = useState('');
  const [actionError, setActionError] = useState('');
  const [cancelPrompt, setCancelPrompt] = useState(false);
  const [replacementSources, setReplacementSources] = useState({});
  const [messageDrafts, setMessageDrafts] = useState({});
  const selectedOrder = orders.find((order) => order.id === selectedId) ?? orders[0] ?? null;
  const pendingItems = selectedOrder?.items.filter((item) => item.allocations.some(
    (allocation) => !['received', 'replaced'].includes(allocation.status),
  )) ?? [];

  useEffect(() => {
    const requestedOrderId = Number(navigationOptions.orderId);
    if (requestedOrderId && orders.some((order) => Number(order.id) === requestedOrderId)) {
      setSelectedId(requestedOrderId);
    }
  }, [navigationOptions.orderId, navigationOptions.navNonce, orders]);

  useEffect(() => {
    if (!isLoading && selectedOrder) {
      const targetId = navigationOptions.allocationId
        ? `dashboard-allocation-${navigationOptions.allocationId}`
        : navigationOptions.orderId
          ? `dashboard-order-${navigationOptions.orderId}`
          : null;
      // Focus once per navigation, once the record is on screen (the linked order may be selected a
      // render later): a live status reload must not pull the page back to the record.
      const key = `${targetId}:${navigationOptions.navNonce ?? 0}`;
      if (targetId && focusedRef.current !== key && document.getElementById(targetId)) {
        focusedRef.current = key;
        focusDashboardRecord(targetId);
      }
    }
  }, [isLoading, navigationOptions.allocationId, navigationOptions.orderId, navigationOptions.navNonce, selectedOrder]);

  async function runAction(key, endpoint, ...args) {
    setSavingKey(key);
    setActionError('');
    try {
      await request(endpoint, ...args);
      setCancelPrompt(false);
      refresh();
    } catch (requestError) {
      console.error(`OnlineOrdersPage.${endpoint}: action failed`, {
        orderId: selectedOrder?.id,
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError(requestError?.status === 409
        ? 'تغيّرت حالة الطلب قبل تنفيذ الإجراء. حدّث التفاصيل ثم راجع الخطوة التالية.'
        : 'تعذّر تنفيذ الإجراء. حدّث التفاصيل وحاول مرة أخرى.');
    } finally {
      setSavingKey('');
    }
  }

  async function sendMessage(event, allocation) {
    event.preventDefault();
    const key = `message-${allocation.id}`;
    const body = (messageDrafts[allocation.id] ?? '').trim();
    if (!body || !selectedOrder) return;
    setSavingKey(key);
    setActionError('');
    try {
      await request('sendFulfillmentMessage', selectedOrder.id, allocation.id, body);
      setMessageDrafts((current) => ({ ...current, [allocation.id]: '' }));
      refresh();
    } catch (requestError) {
      console.error('OnlineOrdersPage.sendMessage: message failed', {
        orderId: selectedOrder.id,
        allocationId: allocation.id,
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError('تعذّر إرسال الرسالة إلى المصدر. أعد المحاولة.');
    } finally {
      setSavingKey('');
    }
  }

  return (
    <div className={styles.page}>
      {echoReady && broadcastChannelKey ? (
        <FulfillmentStatusSubscriber broadcastChannelKey={broadcastChannelKey} useEcho={useEcho} onChange={refresh} />
      ) : null}
      <header className={styles.header}>
        <div className={styles.headerMark} aria-hidden="true"><PackageCheck size={25} /></div>
        <div>
          <h1>طلبات الأونلاين</h1>
          <p>تابع كل حصة من مصدرها حتى تأكيد وصولها، ثم جهّز الطلب في طرد واحد.</p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={refresh} disabled={isLoading}>تحديث الطلبات</Button>
      </header>

      {error ? (
        <div className={styles.notice} role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>تعذّر تحميل الطلبات.</span>
          <Button size="sm" variant="outline" onClick={refresh}>إعادة المحاولة</Button>
        </div>
      ) : null}
      {actionError ? <p className={styles.actionError} role="alert">{actionError}</p> : null}

      {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل الطلبات...</p> : null}
      {!isLoading && orders.length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title="لا توجد طلبات أونلاين قيد التجهيز"
          description="ستظهر الطلبات التي تحتوي على حصص مخزون مخصصة هنا."
        />
      ) : null}

      {!isLoading && selectedOrder ? (
        <div className={styles.workspace}>
          <aside className={styles.orderList} aria-label="قائمة الطلبات">
            <div className={styles.listHeading}>
              <h2>الطلبات</h2>
              <span>{toLatinNum(orders.length)}</span>
            </div>
            {orders.map((order) => (
              <button
                type="button"
                key={order.id}
                className={`${styles.orderOption} ${selectedOrder.id === order.id ? styles.selected : ''}`}
                onClick={() => { setSelectedId(order.id); setCancelPrompt(false); setActionError(''); }}
                aria-current={selectedOrder.id === order.id ? 'true' : undefined}
              >
                <strong><bdi dir="ltr">{order.order_number}</bdi></strong>
                <span><bdi>{order.customer.name}</bdi></span>
                <small>{order.status_label} · {formatDate(order.placed_at)}</small>
              </button>
            ))}
          </aside>

          <article id={`dashboard-order-${selectedOrder.id}`} tabIndex={-1} className={styles.detail} aria-label={`تفاصيل الطلب ${selectedOrder.order_number}`}>
            <div className={styles.detailHeader}>
              <div>
                <p className={styles.orderNumber}>طلب رقم <bdi dir="ltr">{selectedOrder.order_number}</bdi></p>
                <h2>{selectedOrder.status_label}</h2>
              </div>
              <span className={styles.parcelCount}>
                <Truck size={17} aria-hidden="true" />
                {selectedOrder.parcel_count ? 'طرد واحد' : 'شحنة واحدة بعد اكتمال الاستلام'}
              </span>
            </div>

            <section className={styles.customer} aria-labelledby="customer-title">
              <h3 id="customer-title">بيانات العميل والتوصيل</h3>
              <div className={styles.customerGrid}>
                <p><span>العميل</span><strong><bdi>{selectedOrder.customer.name}</bdi></strong></p>
                <p><span>البريد الإلكتروني</span><strong><bdi dir="ltr">{selectedOrder.customer.email}</bdi></strong></p>
                <p><span>الهاتف</span><strong><bdi dir="ltr">{selectedOrder.shipping?.recipient_phone ?? selectedOrder.customer.phone}</bdi></strong></p>
                <p className={styles.address}><span><MapPin size={15} aria-hidden="true" />عنوان التسليم</span><strong><bdi>{selectedOrder.shipping?.street}</bdi>، <bdi>{selectedOrder.shipping?.city}</bdi>، <bdi>{selectedOrder.shipping?.country}</bdi></strong></p>
              </div>
            </section>

            {selectedOrder.can_cancel ? (
              <section className={styles.assemblyStatus} aria-label="حالة التجميع">
                <Truck size={21} aria-hidden="true" />
                <div>
                  <h3>{pendingItems.length ? 'الشحن ينتظر اكتمال التجميع' : 'اكتمل الاستلام، الطلب جاهز للتجهيز في طرد واحد'}</h3>
                  <p>{pendingItems.length ? <>بانتظار استكمال: {pendingItems.map((item, index) => <span key={item.id ?? index}>{index ? '، ' : ''}<bdi>{item.product_name}</bdi></span>)}</> : 'يبقى الإلغاء متاحاً حتى تأكيد الشحن.'}</p>
                </div>
              </section>
            ) : null}

            <section className={styles.items} aria-label="حصص الطلب ومصادرها">
              <div className={styles.sectionHeading}>
                <h3>المنتجات ومصادر المخزون</h3>
                <span>{toLatinNum(selectedOrder.items.length)} منتجات</span>
              </div>
              {selectedOrder.items.map((item) => (
                <div className={styles.item} key={item.id}>
                  <div className={styles.itemHeading}>
                    <div>
                      <h4><bdi>{item.product_name}</bdi></h4>
                      <p>{toLatinNum(item.quantity)} قطعة · {formatCurrency(item.line_total)}</p>
                    </div>
                  </div>
                  {item.allocations.map((allocation) => (
                    <section id={`dashboard-allocation-${allocation.id}`} tabIndex={-1} className={styles.allocation} key={allocation.id} aria-label={`${item.product_name} من ${allocation.source.name}`}>
                      <div className={styles.allocationHeader}>
                        <div>
                          <strong><bdi>{allocation.source.name}</bdi></strong>
                          <span>{toLatinNum(allocation.quantity)} قطعة إلى <bdi>{allocation.destination.name}</bdi></span>
                        </div>
                        <span className={styles.status} data-tone={statusTone(allocation.status)}>{allocation.status_label}</span>
                      </div>
                      <FulfillmentTimeline status={allocation.status} />

                      {allocation.shortage_note ? (
                        <p className={styles.shortage}><AlertTriangle size={16} aria-hidden="true" /><bdi>{allocation.shortage_note}</bdi></p>
                      ) : null}
                      {allocation.order_cancelled && allocation.status === 'in_transit' ? (
                        <p className={styles.transitNote}>الطلب ملغي والحصة ما زالت في النقل. أكّد استلامها عند وصولها لإعادتها إلى رصيد الأونلاين.</p>
                      ) : null}
                      {allocation.replacement ? (
                        <p className={styles.replacement}>المصدر البديل: <bdi>{allocation.replacement.source_name}</bdi></p>
                      ) : null}
                      {allocation.replacement_for ? (
                        <p className={styles.replacement}>استبدلت الحصة القادمة من <bdi>{allocation.replacement_for.source_name}</bdi></p>
                      ) : null}

                      {allocation.messages?.length ? (
                        <div className={styles.messages} aria-label="سجل الرسائل">
                          {allocation.messages.map((message) => (
                            <p key={message.id}><strong><bdi>{message.sender}</bdi></strong><span dir="auto">{message.body}</span></p>
                          ))}
                        </div>
                      ) : null}

                      {allocation.status === 'in_transit' && selectedOrder.status !== 'cancelled' ? (
                        <Button icon={CheckCircle2} loading={savingKey === `receive-${allocation.id}`} onClick={() => runAction(`receive-${allocation.id}`, 'receiveOrderAllocation', selectedOrder.id, allocation.id)}>
                          تأكيد استلام الكمية
                        </Button>
                      ) : null}

                      {allocation.status === 'shortage' && selectedOrder.can_cancel ? (
                        <div className={styles.replace}>
                          <label htmlFor={`replacement-${allocation.id}`}>مصدر بديل متاح بالكمية المطلوبة</label>
                          <div>
                            <select
                              id={`replacement-${allocation.id}`}
                              value={replacementSources[allocation.id] ?? ''}
                              onChange={(event) => setReplacementSources((current) => ({ ...current, [allocation.id]: event.target.value }))}
                            >
                              <option value="">اختر مصدراً</option>
                              {allocation.alternatives.map((source) => (
                                <option key={source.store_id} value={source.store_id}>
                                  {source.name} · المتاح {toLatinNum(source.available_quantity)}
                                </option>
                              ))}
                            </select>
                            <Button
                              variant="outline"
                              loading={savingKey === `replace-${allocation.id}`}
                              disabled={!replacementSources[allocation.id]}
                              onClick={() => runAction(`replace-${allocation.id}`, 'replaceOrderAllocation', selectedOrder.id, allocation.id, Number(replacementSources[allocation.id]))}
                            >
                              اعتماد المصدر البديل
                            </Button>
                          </div>
                          {allocation.alternatives.length === 0 ? <small>لا يوجد مصدر آخر يملك الكمية المطلوبة حالياً.</small> : null}
                        </div>
                      ) : null}

                      <form className={styles.messageForm} onSubmit={(event) => sendMessage(event, allocation)}>
                        <label htmlFor={`online-message-${allocation.id}`}>رسالة إلى <bdi>{allocation.source.name}</bdi></label>
                        <div>
                          <input
                            dir="auto"
                            id={`online-message-${allocation.id}`}
                            value={messageDrafts[allocation.id] ?? ''}
                            onChange={(event) => setMessageDrafts((current) => ({ ...current, [allocation.id]: event.target.value }))}
                            maxLength={2000}
                            placeholder="استفسار أو توضيح عن هذه الحصة"
                          />
                          <Button type="submit" size="sm" variant="outline" loading={savingKey === `message-${allocation.id}`} disabled={!(messageDrafts[allocation.id] ?? '').trim()}>إرسال</Button>
                        </div>
                      </form>
                    </section>
                  ))}
                </div>
              ))}
            </section>

            <section className={styles.summary} aria-labelledby="summary-title">
              <h3 id="summary-title">ملخص الطلب</h3>
              <dl>
                <div><dt>المنتجات</dt><dd>{formatCurrency(selectedOrder.item_total)}</dd></div>
                <div><dt>رسوم الشحن المحفوظة</dt><dd>{formatCurrency(selectedOrder.shipping_fee)}</dd></div>
                {selectedOrder.wrapping_fee ? <div><dt>التغليف</dt><dd>{formatCurrency(selectedOrder.wrapping_fee)}</dd></div> : null}
                <div className={styles.grandTotal}><dt>الإجمالي</dt><dd>{formatCurrency(selectedOrder.total)}</dd></div>
              </dl>
            </section>

            <footer className={styles.orderActions}>
              {selectedOrder.can_cancel ? (
                cancelPrompt ? (
                  <div className={styles.cancelPrompt} role="group" aria-label="تأكيد إلغاء الطلب">
                    <p>سيُعاد المخزون الذي لم يدخل النقل إلى مصدره، وتبقى الحصص بالطريق معلّقة حتى تأكيد وصولها.</p>
                    <Button variant="danger" icon={XCircle} loading={savingKey === 'cancel'} onClick={() => runAction('cancel', 'cancelOrder', selectedOrder.id)}>تأكيد إلغاء الطلب</Button>
                    <Button variant="outline" onClick={() => setCancelPrompt(false)}>متابعة التجهيز</Button>
                  </div>
                ) : (
                  <Button variant="outline" icon={XCircle} onClick={() => setCancelPrompt(true)}>إلغاء الطلب</Button>
                )
              ) : null}
              {selectedOrder.can_ship && selectedOrder.status !== 'shipped' ? (
                <Button icon={Truck} loading={savingKey === 'ship'} onClick={() => runAction('ship', 'shipOrder', selectedOrder.id)}>
                  شحن الطلب في طرد واحد
                </Button>
              ) : null}
              {selectedOrder.status === 'shipped' ? <p className={styles.shippedNote}>تم شحن الطلب في طرد واحد بتاريخ {formatDate(selectedOrder.shipped_at)}.</p> : null}
            </footer>
          </article>
        </div>
      ) : null}
    </div>
  );
}
