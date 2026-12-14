import { useCallback, useEffect, useRef, useState } from 'react';
import { useEcho } from '@laravel/echo-react';
import { AlertTriangle, PackageCheck, RefreshCw, Truck } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import {
  describeApiError,
  fetchOrderFulfillmentTasks,
  handoffOrderFulfillmentTask,
  reportOrderFulfillmentShortage,
  sendOrderFulfillmentMessage,
} from '../../api/adminApi.js';
import { useAdmin } from '../../context/adminContext.js';
import { toLatinNum } from '../../utils/formatters.js';
import { ensureStaffEcho } from '../../utils/staffEcho.js';
import FulfillmentStatusSubscriber from '../../../../shared/FulfillmentStatusSubscriber.jsx';
import styles from './WarehouseFulfillment.module.css';

// The warehouse's own wording for the statuses it acts on; any later status (received, cancelled_*) shows
// the server's Arabic `status_label`, never the raw key (#243).
const WAREHOUSE_STATUS_NAMES = {
  reserved: 'محجوز في المستودع',
  in_transit: 'بالطريق إلى الأونلاين',
  shortage: 'نقص قيد التحقق',
  cancelled_at_source: 'أُعيد إلى رصيد المستودع',
};

function statusName(task) {
  return WAREHOUSE_STATUS_NAMES[task.status] ?? task.status_label ?? 'حالة غير معروفة';
}

export default function WarehouseFulfillmentPage({ navigationOptions = {} }) {
  const { profile, broadcastChannelKey } = useAdmin();
  const echoReady = ensureStaffEcho(profile?.id && broadcastChannelKey ? `admin:${profile.id}:${broadcastChannelKey}` : null);
  const focusedRef = useRef(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [shortageId, setShortageId] = useState(null);
  const [shortageNote, setShortageNote] = useState('');
  const [messageDrafts, setMessageDrafts] = useState({});
  const focusedAllocationId = navigationOptions?.allocationId ? Number(navigationOptions.allocationId) : null;

  // A silent reload (a live status change, #243) keeps the list and its drafts on screen while it
  // fetches, and leaves the last list in place if it fails.
  const loadTasks = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await fetchOrderFulfillmentTasks();
      setTasks(data?.tasks ?? []);
      setLoadError(null);
    } catch (error) {
      console.error('WarehouseFulfillmentPage.loadTasks: failed to load warehouse tasks', {
        silent,
        status: error?.status,
        message: error?.message,
      });
      if (!silent) setLoadError(error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);
  const reloadSilently = useCallback(() => loadTasks({ silent: true }), [loadTasks]);

  useEffect(() => { loadTasks(); }, [loadTasks]);

  useEffect(() => {
    if (loading || !focusedAllocationId) return;
    const node = document.getElementById(`dashboard-allocation-${focusedAllocationId}`);
    // Focus once per navigation: a live status reload must not pull the page back to the card.
    const key = `${focusedAllocationId}:${navigationOptions?.navNonce ?? 0}`;
    if (node && focusedRef.current !== key) {
      focusedRef.current = key;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.focus({ preventScroll: true });
    }
  }, [loading, tasks, focusedAllocationId, navigationOptions?.navNonce]);

  async function runAction(task, action) {
    setSavingId(task.id);
    setActionError('');
    try {
      await action();
      setShortageId(null);
      setShortageNote('');
      await loadTasks();
    } catch (error) {
      console.error('WarehouseFulfillmentPage.runAction: fulfillment update failed', {
        allocationId: task.id,
        status: error?.status,
        message: error?.message,
      });
      setActionError(describeApiError(error, 'تعذّر تحديث حصة المستودع. أعد تحميل الصفحة وحاول مرة أخرى.'));
    } finally {
      setSavingId(null);
    }
  }

  function submitShortage(event, task) {
    event.preventDefault();
    runAction(task, () => reportOrderFulfillmentShortage(task.id, shortageNote.trim()));
  }

  function submitMessage(event, task) {
    event.preventDefault();
    const body = (messageDrafts[task.id] ?? '').trim();
    if (!body) return;
    runAction(task, async () => {
      await sendOrderFulfillmentMessage(task.id, body);
      setMessageDrafts((current) => ({ ...current, [task.id]: '' }));
    });
  }

  return (
    <div className={styles.page}>
      {echoReady && broadcastChannelKey ? (
        <FulfillmentStatusSubscriber broadcastChannelKey={broadcastChannelKey} useEcho={useEcho} onChange={reloadSilently} />
      ) : null}
      <header className={styles.header}>
        <div className={styles.headerMark} aria-hidden="true"><PackageCheck size={25} /></div>
        <div>
          <h1>تجهيز حصص المستودع</h1>
          <p>جهّز الكميات المعتمدة للمتجر الإلكتروني وسجّل انتقالها من المستودع إلى مركز التجميع.</p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={() => loadTasks()} loading={loading}>تحديث المهام</Button>
      </header>

      {loadError ? <p className={styles.error} role="alert">{describeApiError(loadError, 'تعذّر تحميل مهام المستودع.')}</p> : null}
      {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
      {loading ? <p role="status">جارٍ تحميل حصص المستودع...</p> : null}
      {!loading && !loadError && tasks.length === 0 ? (
        <EmptyState icon={PackageCheck} title="لا توجد حصص تجهيز للمستودع" description="تظهر هنا الكميات المحجوزة من المستودع لطلبات الأونلاين." />
      ) : null}

      {!loading && tasks.length > 0 ? (
        <section className={styles.taskList} aria-label="حصص تجهيز المستودع">
          {tasks.map((task) => (
            <article
              key={task.id}
              id={`dashboard-allocation-${task.id}`}
              tabIndex={-1}
              data-focused={focusedAllocationId === Number(task.id) ? 'true' : undefined}
              className={styles.task}
            >
              <div className={styles.taskHeading}>
                <div>
                  <p>الطلب <bdi dir="ltr">{task.order_number}</bdi></p>
                  <h2><bdi>{task.product_name}</bdi></h2>
                </div>
                <span className={styles.status} data-status={task.status}>{statusName(task)}</span>
              </div>
              <dl className={styles.facts}>
                <div><dt>الكمية</dt><dd>{toLatinNum(task.quantity)} قطعة</dd></div>
                <div><dt>وجهة التسليم</dt><dd><bdi>{task.destination.name}</bdi></dd></div>
              </dl>
              {task.shortage_note ? <p className={styles.note}><AlertTriangle size={16} /><bdi>{task.shortage_note}</bdi></p> : null}
              {task.order_cancelled && task.status === 'in_transit' ? <p className={styles.transit}>أُلغي الطلب أثناء النقل. أبقِ الحصة في عهدة النقل حتى تسليمها للأونلاين.</p> : null}
              {task.messages?.length ? (
                <div className={styles.messages} aria-label="رسائل التنسيق">
                  {task.messages.map((message) => <p key={message.id}><strong><bdi>{message.sender}</bdi></strong><span dir="auto">{message.body}</span></p>)}
                </div>
              ) : null}
              {task.status === 'reserved' && !task.order_cancelled ? (
                <div className={styles.actions}>
                  <Button icon={Truck} loading={savingId === task.id} onClick={() => runAction(task, () => handoffOrderFulfillmentTask(task.id))}>تسجيل التسليم إلى الأونلاين</Button>
                  {shortageId === task.id ? (
                    <form className={styles.shortageForm} onSubmit={(event) => submitShortage(event, task)}>
                      <label htmlFor={`warehouse-shortage-${task.id}`}>ملاحظة عن النقص (اختياري)</label>
                      <textarea dir="auto" id={`warehouse-shortage-${task.id}`} value={shortageNote} onChange={(event) => setShortageNote(event.target.value)} maxLength={1000} rows={2} />
                      <div>
                        <Button type="submit" variant="danger" loading={savingId === task.id}>إرسال بلاغ النقص</Button>
                        <Button variant="outline" onClick={() => setShortageId(null)}>إلغاء</Button>
                      </div>
                    </form>
                  ) : (
                    <Button variant="outline" icon={AlertTriangle} disabled={savingId === task.id} onClick={() => setShortageId(task.id)}>الإبلاغ عن نقص</Button>
                  )}
                </div>
              ) : null}
              <form className={styles.messageForm} onSubmit={(event) => submitMessage(event, task)}>
                <label htmlFor={`warehouse-message-${task.id}`}>ملاحظة لفريق الأونلاين</label>
                <div>
                  <input dir="auto" id={`warehouse-message-${task.id}`} value={messageDrafts[task.id] ?? ''} onChange={(event) => setMessageDrafts((current) => ({ ...current, [task.id]: event.target.value }))} maxLength={2000} placeholder="اكتب رسالة عن هذه الحصة" />
                  <Button type="submit" size="sm" variant="outline" loading={savingId === task.id} disabled={!(messageDrafts[task.id] ?? '').trim()}>إرسال</Button>
                </div>
              </form>
            </article>
          ))}
        </section>
      ) : null}
    </div>
  );
}
