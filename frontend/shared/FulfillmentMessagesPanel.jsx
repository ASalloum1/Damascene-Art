import LoadFailure from './LoadFailure.jsx';
import NoSearchMatch from './NoSearchMatch.jsx';
import TruncatedValue from './TruncatedValue.jsx';
import { ReplyComposer } from './replyComposer/ReplyComposer.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchFulfillmentMessages, sendFulfillmentMessage } from './internalMessagingApi.mjs';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import { shortDayTimeText } from './staffDateTime.mjs';
import { useReplyDrafts } from './useReplyDrafts.js';
import ui from './ui/controls.module.css';

const sourceName = (thread, english) => storeDisplayName({ name: thread.source_store_name, kind: thread.source_store_kind }, english);

const messageTime = (isoString, english) => (isoString ? shortDayTimeText(isoString, english) : '');

// Reloads the threads when a fulfillment task message arrives (#243). The event carries ids only:
// the reload goes through the API, which returns only the tasks this staff member may open. It also
// reloads on every (re)subscription, so a message sent while the socket was away is not missed:
// pusher-js resubscribes every channel on each `connected` (src/core/pusher.ts, `subscribeAll`).
function FulfillmentMessagesSubscriber({ broadcastChannelKey, useEcho, onChange }) {
  const callbackRef = useRef(onChange);

  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  const { channel } = useEcho(
    `fulfillment-messages.${broadcastChannelKey}`,
    '.fulfillment.message.sent',
    () => callbackRef.current(),
    [broadcastChannelKey],
  );

  useEffect(() => {
    const sub = typeof channel === 'function' ? channel()?.subscription : null;
    if (!sub || typeof sub.bind !== 'function') return undefined;
    const handleSubscribed = () => callbackRef.current();
    sub.bind('pusher:subscription_succeeded', handleSubscribed);
    return () => {
      if (typeof sub.unbind === 'function') sub.unbind('pusher:subscription_succeeded', handleSubscribed);
    };
  }, [channel, broadcastChannelKey]);

  return null;
}

export default function FulfillmentMessagesPanel({
  currentUserId,
  broadcastChannelKey = null,
  useEcho,
  english,
  icons,
  onNavigate,
  notify,
}) {
  const { ArrowLeft, ArrowRight, Lock, MessageSquare } = icons;
  const [threads, setThreads] = useState([]);
  const [selectedAllocationId, setSelectedAllocationId] = useState(null);
  const [search, setSearch] = useState('');
  const { body, setBody, clear: clearReply, edited: replyEdited } = useReplyDrafts(selectedAllocationId);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const messagesEndRef = useRef(null);

  const loadThreads = useCallback(async (signal) => {
    try {
      const data = await fetchFulfillmentMessages({ signal });
      if (signal?.aborted) return;
      setThreads(data.threads ?? []);
      setError(null);
    } catch (err) {
      if (!signal?.aborted) setError(err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  // The newest load wins: a realtime reload aborts the one still in flight.
  const loadAbortRef = useRef(null);
  const reloadThreads = useCallback(() => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    void loadThreads(controller.signal);
  }, [loadThreads]);

  useEffect(() => {
    reloadThreads();
    return () => loadAbortRef.current?.abort();
  }, [reloadThreads]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => (
      (t.order_number || '').toLowerCase().includes(q)
      || (t.product_name || '').toLowerCase().includes(q)
      || sourceName(t, english).toLowerCase().includes(q)
    ));
  }, [threads, search, english]);

  const activeThread = useMemo(
    () => threads.find((t) => t.allocation_id === selectedAllocationId) ?? null,
    [threads, selectedAllocationId],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.messages?.length, selectedAllocationId]);

  async function handleSend(event) {
    event.preventDefault();
    if (!selectedAllocationId || !body.trim() || sending) return;
    setSending(true);
    try {
      const data = await sendFulfillmentMessage(selectedAllocationId, body);
      if (data.thread) {
        setThreads((prev) => prev.map((t) => (t.allocation_id === data.thread.allocation_id ? data.thread : t)));
      }
      clearReply();
    } catch (err) {
      // A failed send is an operation error: the app's toast through `notify` (#243, owner decisions 17.3 and Q52).
      notify({ message: err?.message || (english ? 'Failed to send fulfillment message.' : 'تعذّر إرسال رسالة التجهيز.'), type: 'error' });
    } finally {
      setSending(false);
    }
  }

  const BackIcon = english ? ArrowLeft : ArrowRight;

  return (
    <>
      {useEcho && broadcastChannelKey ? (
        <FulfillmentMessagesSubscriber
          broadcastChannelKey={broadcastChannelKey}
          useEcho={useEcho}
          onChange={reloadThreads}
        />
      ) : null}
      <div className="im-layout" data-mobile-view={selectedAllocationId ? 'thread' : 'list'} data-edited={replyEdited}>
        <section className="im-sidebar" aria-label={english ? 'Fulfillment task messages' : 'رسائل مهام التجهيز'}>
          <div className="im-sidebar-top">
            <input
              dir="auto"
              type="search"
              className={ui.field}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={english ? 'Search fulfillment tasks…' : 'بحث في مهام التجهيز…'}
              aria-label={english ? 'Search fulfillment tasks' : 'بحث في مهام التجهيز'}
            />
          </div>

          <div className="im-conv-list">
            {error ? (
              <LoadFailure
                inPanel
                compact
                title={english ? 'Could not load the fulfillment messages' : 'تعذّر تحميل رسائل التجهيز'}
                cause={apiErrorMessage(error, { lang: english ? 'en' : 'ar' })}
                onRetry={() => { setLoading(true); reloadThreads(); }}
                retrying={loading}
              />
            ) : null}
            {filteredThreads.length > 0 ? (
              <div role="list">
                {filteredThreads.map((thread) => {
                  const lastMsg = thread.messages?.at(-1) ?? null;
                  return (
                    <div key={thread.allocation_id} role="listitem">
                      <button
                        type="button"
                        className="im-conv-item"
                        data-active={selectedAllocationId === thread.allocation_id ? 'true' : 'false'}
                        onClick={() => setSelectedAllocationId(thread.allocation_id)}
                      >
                        <div className="im-conv-top">
                          <span className="im-conv-name"><bdi dir="ltr">{thread.order_number}</bdi> · <bdi>{thread.product_name}</bdi></span>
                          <span className="im-conv-time">{messageTime(thread.last_message_at, english)}</span>
                        </div>
                        <div className="im-pill-row">
                          <span className="im-pill" data-tone="link">
                            {english ? 'Fulfillment task' : 'مهمة تجهيز'}
                          </span>
                          <span className="im-pill">
                            <bdi>{sourceName(thread, english)}</bdi> × {thread.quantity}
                          </span>
                        </div>
                        <div className="im-conv-preview-row">
                          <p className="im-conv-preview">
                            {lastMsg?.body ? <TruncatedValue>{lastMsg.body}</TruncatedValue> : (english ? 'No task messages yet' : 'لا توجد رسائل على المهمة بعد')}
                          </p>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : error ? null : loading ? (
              <div className="im-empty-box" role="status">
                <p>{english ? 'Loading fulfillment tasks…' : 'جارٍ تحميل مهام التجهيز…'}</p>
              </div>
            ) : search.trim() ? (
              <NoSearchMatch>{english ? 'No tasks match your search' : 'لا توجد مهام مطابقة للبحث'}</NoSearchMatch>
            ) : (
              <div className="im-empty-box">
                <MessageSquare size={28} />
                <h2 className="im-empty-title">
                  {english ? 'No fulfillment task messages' : 'لا توجد رسائل مهام تجهيز'}
                </h2>
                <p>
                  {english
                    ? 'Authorized fulfillment task discussions appear here alongside task cards.'
                    : 'تظهر هنا رسائل مهام التجهيز المصرّح بها مع رابط مباشر لبطاقة المهمة.'}
                </p>
              </div>
            )}
          </div>
        </section>

        <div className="im-thread-panel">
          {!activeThread ? (
            <div className="im-empty-box">
              <MessageSquare size={32} />
              <h2 className="im-empty-title">
                {english ? 'Select a fulfillment task' : 'اختر مهمة تجهيز لعرض رسائلها'}
              </h2>
              <p>
                {english
                  ? 'Messages sent here stay synchronized with the fulfillment task card.'
                  : 'تبقى الرسائل المرسلة هنا متزامنة مع بطاقة مهمة التجهيز.'}
              </p>
            </div>
          ) : (
            <>
              <div className="im-thread-header">
                <div className="im-thread-peer">
                  <button
                    type="button"
                    className={`${ui.outline} ${ui.sm} im-back-btn`}
                    onClick={() => setSelectedAllocationId(null)}
                    aria-label={english ? 'Back to tasks' : 'العودة إلى المهام'}
                  >
                    <BackIcon size={16} />
                  </button>
                  <div className="im-thread-peer-meta">
                    <div className="im-conv-name">
                      <bdi dir="ltr">{activeThread.order_number}</bdi> · <bdi>{activeThread.product_name}</bdi> (×{activeThread.quantity})
                    </div>
                    <div className="im-conv-role"><bdi>{sourceName(activeThread, english)}</bdi></div>
                  </div>
                </div>
                <div className="im-thread-actions">
                  {onNavigate && activeThread.target_page ? (
                    <button
                      type="button"
                      className={`${ui.outline} ${ui.sm}`}
                      onClick={() => onNavigate(activeThread.target_page, {
                        orderId: activeThread.order_id,
                        allocationId: activeThread.allocation_id,
                      })}
                    >
                      {english ? 'Open task card' : 'فتح بطاقة المهمة'}
                    </button>
                  ) : (
                    <a className={`${ui.outline} ${ui.sm}`} href={activeThread.task_link}>
                      {english ? 'Open task card' : 'فتح بطاقة المهمة'}
                    </a>
                  )}
                  <span className="im-immutable-note">
                    <Lock size={13} />
                    <span>{english ? 'Scoped task log' : 'سجل مهمة محصور النطاق'}</span>
                  </span>
                </div>
              </div>

              <div className="im-messages" aria-live="polite">
                {(activeThread.messages ?? []).length === 0 ? (
                  <div className="im-empty-box">
                    <p>{english ? 'No messages on this fulfillment task yet.' : 'لا توجد رسائل على مهمة التجهيز بعد.'}</p>
                  </div>
                ) : (
                  activeThread.messages.map((msg) => {
                    const isOwn = Number(msg.sender_user_id) === Number(currentUserId);
                    return (
                      <div key={msg.id} className="im-msg-row" data-own={isOwn ? 'true' : 'false'}>
                        <div className="im-bubble">
                          <p dir="auto" className="im-msg-text">{msg.body}</p>
                        </div>
                        <span className="im-msg-meta">
                          <bdi>{msg.sender_name || ''}</bdi> · {messageTime(msg.created_at, english)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <ReplyComposer
                className="im-composer"
                english={english}
                body={body}
                onBodyChange={setBody}
                sending={sending}
                onSend={handleSend}
                labels={{
                  replyPlaceholder: english ? 'Write a fulfillment task note…' : 'اكتب ملاحظة لمهمة التجهيز…',
                  replyLabel: english ? 'Fulfillment message text' : 'نص رسالة التجهيز',
                }}
              />
            </>
          )}
        </div>
      </div>
    </>
  );
}
