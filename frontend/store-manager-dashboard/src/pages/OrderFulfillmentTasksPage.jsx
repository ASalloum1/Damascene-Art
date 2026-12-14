import { useEffect, useRef, useState } from 'react';
import { useEcho } from '@laravel/echo-react';
import { AlertTriangle, Boxes, MessageSquare, PackageCheck, RefreshCw, Truck } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import FulfillmentTimeline from '../components/FulfillmentTimeline.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import { focusDashboardRecord } from '../utils/dashboardNavigation.js';
import { ensureStaffEcho } from '../utils/staffEcho.js';
import FulfillmentStatusSubscriber from '../../../shared/FulfillmentStatusSubscriber.jsx';
import styles from './OrderFulfillmentTasksPage.module.css';

export default function OrderFulfillmentTasksPage({ navigationOptions = {} }) {
  const { request } = useStoreManager();
  const { user } = useAuth();
  const broadcastChannelKey = user?.broadcastChannelKey ?? null;
  const echoReady = ensureStaffEcho(
    user?.id && broadcastChannelKey ? `${user.role || 'store-manager'}:${user.id}:${broadcastChannelKey}` : null,
  );
  const { data, error, isLoading, refresh } = useStoreResource('orderFulfillmentTasks');
  const focusedRef = useRef(null);
  const [savingId, setSavingId] = useState(null);
  const [shortageTaskId, setShortageTaskId] = useState(null);
  const [shortageNote, setShortageNote] = useState('');
  const [messageDrafts, setMessageDrafts] = useState({});
  const [actionError, setActionError] = useState('');
  const tasks = data?.tasks ?? [];

  useEffect(() => {
    if (!isLoading && data && navigationOptions.allocationId) {
      // Focus once per navigation, once the card is on screen: a live status reload must not pull
      // the page back to the card.
      const targetId = `dashboard-allocation-${navigationOptions.allocationId}`;
      const key = `${navigationOptions.allocationId}:${navigationOptions.navNonce ?? 0}`;
      if (focusedRef.current === key || !document.getElementById(targetId)) return;
      focusedRef.current = key;
      focusDashboardRecord(targetId);
    }
  }, [data, isLoading, navigationOptions.allocationId, navigationOptions.navNonce]);

  async function perform(task, endpoint, ...args) {
    setSavingId(task.id);
    setActionError('');
    try {
      await request(endpoint, task.id, ...args);
      setShortageTaskId(null);
      setShortageNote('');
      refresh();
    } catch (requestError) {
      console.error(`OrderFulfillmentTasksPage.${endpoint}: action failed`, {
        allocationId: task.id,
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError('تعذّر تحديث المهمة. حدّث القائمة وحاول مرة أخرى.');
    } finally {
      setSavingId(null);
    }
  }

  function submitShortage(event, task) {
    event.preventDefault();
    perform(task, 'reportFulfillmentShortage', shortageNote.trim());
  }

  async function sendMessage(event, task) {
    event.preventDefault();
    const body = (messageDrafts[task.id] ?? '').trim();
    if (!body) return;
    setSavingId(task.id);
    setActionError('');
    try {
      await request('sendFulfillmentMessage', task.id, body);
      setMessageDrafts((current) => ({ ...current, [task.id]: '' }));
      refresh();
    } catch (requestError) {
      console.error('OrderFulfillmentTasksPage.sendMessage: message failed', {
        allocationId: task.id,
        status: requestError?.status,
        message: requestError?.message,
      });
      setActionError('تعذّر إرسال الرسالة. أعد المحاولة.');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className={styles.page}>
      {echoReady && broadcastChannelKey ? (
        <FulfillmentStatusSubscriber broadcastChannelKey={broadcastChannelKey} useEcho={useEcho} onChange={refresh} />
      ) : null}
      <header className={styles.header}>
        <div className={styles.headerMark} aria-hidden="true"><Boxes size={24} /></div>
        <div>
          <h1>تجهيز طلبات الأونلاين</h1>
          <p>راجع حصص المنتجات المخصصة لفرعك، ثم سجّل التسليم أو أبلغ عن نقص قبل إرسالها.</p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={refresh} disabled={isLoading}>تحديث المهام</Button>
      </header>

      {error ? (
        <div className={styles.notice} role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>تعذّر تحميل مهام الفرع.</span>
          <Button size="sm" variant="outline" onClick={refresh}>إعادة المحاولة</Button>
        </div>
      ) : null}
      {actionError ? <p className={styles.actionError} role="alert">{actionError}</p> : null}

      {isLoading ? (
        <p className={styles.loading} role="status">جارٍ تحميل مهام الفرع...</p>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title="لا توجد حصص تجهيز لهذا الفرع"
          description="ستظهر هنا المنتجات التي حُجزت من مخزون فرعك لطلبات المتجر الإلكتروني."
        />
      ) : (
        <section className={styles.taskList} aria-label="حصص تجهيز الطلبات">
          {tasks.map((task) => (
            <article id={`dashboard-allocation-${task.id}`} tabIndex={-1} className={styles.task} key={task.id}>
              <div className={styles.taskHeader}>
                <div>
                  <p className={styles.orderNumber}>الطلب <bdi dir="ltr">{task.order_number}</bdi></p>
                  <h2 dir="auto">{task.product_name}</h2>
                </div>
                <span className={styles.status} data-status={task.status}>{task.status_label}</span>
              </div>

              <dl className={styles.facts}>
                <div><dt>الكمية المطلوبة</dt><dd>{toLatinNum(task.quantity)} قطعة</dd></div>
                <div><dt>المصدر</dt><dd dir="auto">{task.source_name}</dd></div>
                <div><dt>وجهة التسليم</dt><dd dir="auto">{task.destination.name}</dd></div>
              </dl>

              <FulfillmentTimeline status={task.status} />

              {task.shortage_note ? (
                <p className={styles.shortageNote}><AlertTriangle size={16} aria-hidden="true" /><bdi>{task.shortage_note}</bdi></p>
              ) : null}
              {task.order_cancelled && task.status === 'in_transit' ? (
                <p className={styles.transitNote}>أُلغي الطلب أثناء النقل. أبقِ الحصة في عهدة النقل وأكّد الاستلام عند وصولها، وسيُعاد رصيدها إلى الأونلاين.</p>
              ) : null}

              {task.messages?.length ? (
                <div className={styles.messages} aria-label="رسائل تنسيق الحصة">
                  {task.messages.map((message) => (
                    <p key={message.id}><strong dir="auto">{message.sender}</strong><span dir="auto">{message.body}</span></p>
                  ))}
                </div>
              ) : null}

              {task.status === 'reserved' && !task.order_cancelled ? (
                <div className={styles.actions}>
                  <Button icon={Truck} loading={savingId === task.id} onClick={() => perform(task, 'handoffFulfillmentTask')}>
                    تسجيل التسليم إلى الأونلاين
                  </Button>
                  {shortageTaskId === task.id ? (
                    <form className={styles.shortageForm} onSubmit={(event) => submitShortage(event, task)}>
                      <label htmlFor={`shortage-${task.id}`}>ما الكمية غير المتاحة؟ (اختياري)</label>
                      <textarea
                        dir="auto"
                        id={`shortage-${task.id}`}
                        value={shortageNote}
                        onChange={(event) => setShortageNote(event.target.value)}
                        maxLength={1000}
                        rows={2}
                      />
                      <div className={styles.formActions}>
                        <Button variant="danger" type="submit" loading={savingId === task.id}>إرسال بلاغ النقص</Button>
                        <Button variant="outline" onClick={() => { setShortageTaskId(null); setShortageNote(''); }}>إلغاء</Button>
                      </div>
                    </form>
                  ) : (
                    <Button variant="outline" icon={AlertTriangle} disabled={savingId === task.id} onClick={() => setShortageTaskId(task.id)}>
                      الإبلاغ عن نقص
                    </Button>
                  )}
                </div>
              ) : null}

              <form className={styles.messageForm} onSubmit={(event) => sendMessage(event, task)}>
                <label htmlFor={`message-${task.id}`}><MessageSquare size={16} aria-hidden="true" />رسالة عن هذه الحصة</label>
                <div>
                  <input
                    dir="auto"
                    id={`message-${task.id}`}
                    value={messageDrafts[task.id] ?? ''}
                    onChange={(event) => setMessageDrafts((current) => ({ ...current, [task.id]: event.target.value }))}
                    maxLength={2000}
                    placeholder="اكتب ملاحظة لفريق الأونلاين"
                  />
                  <Button type="submit" size="sm" variant="outline" loading={savingId === task.id} disabled={!(messageDrafts[task.id] ?? '').trim()}>
                    إرسال
                  </Button>
                </div>
              </form>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
