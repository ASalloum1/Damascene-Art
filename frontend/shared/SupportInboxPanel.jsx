import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  claimSupportConversation,
  fetchSupportConversation,
  fetchSupportConversations,
  fetchSupportCustomers,
  markSupportConversationRead,
  releaseSupportConversation,
  sendSupportMessage,
  startSupportConversation,
  updateSupportConversationStatus,
} from './internalMessagingApi.mjs';
import { useStartPhoto } from './supportStartPhoto/useStartPhoto.js';
// PROTOTYPE ONLY (#230): `?variant=A|B|C` swaps the whole tab for one of three layouts in dev builds.
import { useForcedPhotoState, useSupportInboxPrototype } from './supportInboxPrototype/supportInboxPrototype.js';
import PrototypeVariantBar, { PrototypeBarSpacer } from './supportInboxPrototype/PrototypeVariantBar.jsx';
import LayoutA from './supportInboxPrototype/LayoutA.jsx';
import LayoutB from './supportInboxPrototype/LayoutB.jsx';
import LayoutC from './supportInboxPrototype/LayoutC.jsx';

const PROTOTYPE_LAYOUTS = { A: LayoutA, B: LayoutB, C: LayoutC };

function formatLatinTime(isoString, english) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(english ? 'en-US' : 'ar-EG-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function linkedRecordLabel(record, english) {
  if (!record) return null;
  const typeLabel = record.type === 'order'
    ? (english ? 'Order' : 'طلب')
    : record.type === 'return_request'
      ? (english ? 'Return' : 'إرجاع')
      : (english ? 'Special order' : 'طلب خاص');
  return `${typeLabel} ${record.reference}`;
}

function dedupeMessages(list) {
  const seen = new Set();
  const next = [];
  for (const item of list) {
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  return next.sort((a, b) => Number(a.id) - Number(b.id));
}

function SupportThreadSubscriber({
  conversationId,
  broadcastChannelKey,
  useEcho,
  onThreadMessage,
  onResubscribed,
}) {
  const ref = useRef(onThreadMessage);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    ref.current = onThreadMessage;
  }, [onThreadMessage]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `support-conversations.${conversationId}.${broadcastChannelKey}`,
    '.support.message.sent',
    (payload) => {
      ref.current(payload);
    },
    [conversationId, broadcastChannelKey],
  );

  useEffect(() => {
    hasSubscribedOnceRef.current = false;
    const ch = typeof channel === 'function' ? channel() : null;
    const sub = ch?.subscription;
    if (!sub || typeof sub.bind !== 'function') return undefined;
    const handleSubscribed = () => {
      if (hasSubscribedOnceRef.current) {
        resubscribedRef.current?.();
      } else {
        hasSubscribedOnceRef.current = true;
      }
    };
    sub.bind('pusher:subscription_succeeded', handleSubscribed);
    return () => {
      if (typeof sub.unbind === 'function') {
        sub.unbind('pusher:subscription_succeeded', handleSubscribed);
      }
    };
  }, [channel, conversationId, broadcastChannelKey]);

  return null;
}

export default function SupportInboxPanel({
  currentUserId,
  currentUserRole,
  broadcastChannelKey = null,
  english,
  initialConversationId = null,
  navNonce = 0,
  useEcho,
  icons,
  onUnreadChange,
  onOpenLightbox,
}) {
  const { ArrowLeft, ArrowRight, ImagePlus, Lock, MessageSquare, Plus, Send, X } = icons;
  const isAdmin = currentUserRole === 'admin';

  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(() => (initialConversationId ? Number(initialConversationId) : null));
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState(null);
  const [body, setBody] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null);

  // Proactive support initiation state
  const [proactiveOpen, setProactiveOpen] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [proactiveCustomerId, setProactiveCustomerId] = useState('');
  const [proactiveSubject, setProactiveSubject] = useState('');
  const [proactiveBody, setProactiveBody] = useState('');
  const [startingProactive, setStartingProactive] = useState(false);
  const startPhoto = useStartPhoto();
  const prototype = useSupportInboxPrototype();
  const forcedPhotoState = prototype && prototype.state !== 'live' ? prototype.state : null;
  useForcedPhotoState(prototype, startPhoto);

  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const selectedIdRef = useRef(selectedId);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const loadConversations = useCallback(async (signal) => {
    try {
      const data = await fetchSupportConversations({ signal });
      if (signal?.aborted) return;
      setConversations(data.conversations ?? []);
      onUnreadChange?.(Number(data.total_unread_count ?? 0));
      setError(null);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err?.message || (english ? 'Failed to load support inbox.' : 'تعذّر تحميل صندوق الدعم.'));
      }
    } finally {
      if (!signal?.aborted) setLoadingList(false);
    }
  }, [english, onUnreadChange]);

  const loadThread = useCallback(async (conversationId, signal) => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    setLoadingThread(true);
    try {
      const data = await fetchSupportConversation(conversationId, { signal });
      if (signal?.aborted) return;
      const loadedMessages = dedupeMessages(data.messages ?? []);
      setMessages(loadedMessages);
      if (data.conversation) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === data.conversation.id);
          return exists
            ? prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
            : [data.conversation, ...prev];
        });
      }
      setError(null);
      if (
        (data.conversation?.unread_count ?? 0) > 0
        && loadedMessages.length > 0
        && Number(selectedIdRef.current) === Number(conversationId)
        && (typeof document === 'undefined' || document.visibilityState === 'visible')
      ) {
        const lastId = loadedMessages.at(-1)?.id ?? null;
        const readResult = await markSupportConversationRead(conversationId, lastId);
        if (!signal?.aborted) {
          setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
          onUnreadChange?.(Number(readResult.total_unread_count ?? 0));
          window.dispatchEvent(new Event('system-notifications-updated'));
        }
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(err?.message || (english ? 'Failed to load support conversation.' : 'تعذّر تحميل محادثة الدعم.'));
      }
    } finally {
      if (!signal?.aborted) setLoadingThread(false);
    }
  }, [english, onUnreadChange]);

  useEffect(() => {
    const controller = new AbortController();
    loadConversations(controller.signal);
    return () => controller.abort();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedId(Number(initialConversationId));
    }
  }, [initialConversationId, navNonce]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return undefined;
    }
    const controller = new AbortController();
    loadThread(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId, loadThread]);

  useEffect(() => {
    const handleRefresh = (event) => {
      void loadConversations();
      const targetId = event?.detail?.conversation_id;
      if (selectedIdRef.current && (!targetId || Number(targetId) === Number(selectedIdRef.current))) {
        void loadThread(selectedIdRef.current);
      }
    };
    window.addEventListener('support-messages-refresh', handleRefresh);
    return () => window.removeEventListener('support-messages-refresh', handleRefresh);
  }, [loadConversations, loadThread]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedId]);

  const handleThreadMessage = useCallback((payload) => {
    if (payload?.conversation_id && Number(payload.conversation_id) === Number(selectedIdRef.current)) {
      void loadThread(Number(payload.conversation_id));
    }
  }, [loadThread]);

  const handleThreadResubscribed = useCallback(() => {
    void loadConversations();
    if (selectedIdRef.current) {
      void loadThread(selectedIdRef.current);
    }
  }, [loadConversations, loadThread]);

  // PROTOTYPE ONLY (#230): open the start form when the bar forces a photo state.
  useEffect(() => {
    if (!forcedPhotoState) return undefined;
    setProactiveOpen(true);
    let cancelled = false;
    fetchSupportCustomers()
      .then((data) => {
        if (!cancelled) setCustomers((prev) => (prev.length > 0 ? prev : data.customers ?? []));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [forcedPhotoState]);

  function handleCancelProactive() {
    setProactiveOpen(false);
    startPhoto.clear();
  }

  async function openProactive() {
    setProactiveOpen(true);
    if (customers.length === 0) {
      try {
        const data = await fetchSupportCustomers();
        setCustomers(data.customers ?? []);
      } catch (err) {
        setError(err?.message || (english ? 'Failed to load customers.' : 'تعذّر تحميل قائمة الزبائن.'));
      }
    }
  }

  async function handleToggleProactive() {
    const next = !proactiveOpen;
    setProactiveOpen(next);
    if (next && customers.length === 0) {
      try {
        const data = await fetchSupportCustomers();
        setCustomers(data.customers ?? []);
      } catch (err) {
        setError(err?.message || (english ? 'Failed to load customers.' : 'تعذّر تحميل قائمة الزبائن.'));
      }
    }
  }

  async function handleStartProactive(event) {
    event.preventDefault();
    // Text or a photo starts the conversation (owner decision, 2026-12-10).
    if (!proactiveCustomerId || !proactiveSubject.trim() || (!proactiveBody.trim() && !startPhoto.file) || startingProactive) return;
    setStartingProactive(true);
    setError(null);
    try {
      const data = await startSupportConversation({
        customerUserId: Number(proactiveCustomerId),
        subject: proactiveSubject,
        body: proactiveBody,
        image: startPhoto.file,
      });
      if (data.conversation) {
        setConversations((prev) => [data.conversation, ...prev.filter((c) => c.id !== data.conversation.id)]);
        setSelectedId(data.conversation.id);
      }
      setProactiveOpen(false);
      setProactiveCustomerId('');
      setProactiveSubject('');
      setProactiveBody('');
      startPhoto.clear();
    } catch (err) {
      setError(err?.message || (english ? 'Failed to start support conversation.' : 'تعذّر بدء محادثة الدعم.'));
    } finally {
      setStartingProactive(false);
    }
  }

  async function handleClaim(takeover = false) {
    if (!selectedId || busyAction) return;
    setBusyAction(true);
    setError(null);
    try {
      const data = await claimSupportConversation(selectedId, { takeover });
      if (data.conversation) {
        setConversations((prev) => prev.map((c) => (c.id === data.conversation.id ? data.conversation : c)));
      }
    } catch (err) {
      setError(err?.message || (english ? 'Unable to claim conversation.' : 'تعذّر استلام المحادثة.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRelease() {
    if (!selectedId || busyAction) return;
    setBusyAction(true);
    setError(null);
    try {
      const data = await releaseSupportConversation(selectedId);
      if (data.conversation) {
        setConversations((prev) => prev.map((c) => (c.id === data.conversation.id ? data.conversation : c)));
      }
    } catch (err) {
      setError(err?.message || (english ? 'Unable to release conversation.' : 'تعذّر إلغاء الاستلام.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleStatus(nextStatus) {
    if (!selectedId || busyAction) return;
    setBusyAction(true);
    setError(null);
    try {
      const data = await updateSupportConversationStatus(selectedId, nextStatus);
      if (data.conversation) {
        setConversations((prev) => prev.map((c) => (c.id === data.conversation.id ? data.conversation : c)));
      }
    } catch (err) {
      setError(err?.message || (english ? 'Unable to update status.' : 'تعذّر تحديث حالة المحادثة.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!selectedId || sending) return;
    if (!body.trim() && !imageFile) return;

    setSending(true);
    setError(null);
    try {
      const data = await sendSupportMessage(selectedId, { body, image: imageFile });
      if (data.message) {
        setMessages((prev) => dedupeMessages([...prev, data.message]));
      }
      if (data.conversation) {
        setConversations((prev) => {
          const next = prev.some((c) => c.id === data.conversation.id)
            ? prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
            : [data.conversation, ...prev];
          return next.sort((a, b) => {
            const ta = a.last_message_at ? Date.parse(a.last_message_at) : 0;
            const tb = b.last_message_at ? Date.parse(b.last_message_at) : 0;
            return tb - ta || b.id - a.id;
          });
        });
      }
      setBody('');
      setImageFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(err?.message || (english ? 'Failed to send reply.' : 'تعذّر إرسال الرد.'));
    } finally {
      setSending(false);
    }
  }

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (statusFilter !== 'all' && conv.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        conv.subject,
        conv.customer?.full_name,
        conv.customer?.email,
        conv.claimed_by?.full_name,
        conv.last_message?.body,
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [conversations, search, statusFilter]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const claimedById = activeConversation?.claimed_by?.id ?? null;
  const isClaimedByMe = claimedById !== null && Number(claimedById) === Number(currentUserId);
  const isClaimedByOther = claimedById !== null && !isClaimedByMe;
  const isClosed = activeConversation?.status === 'closed';
  const composerBlockedByClaim = isClaimedByOther && !isAdmin;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const PrototypeLayout = prototype ? PROTOTYPE_LAYOUTS[prototype.layout] : null;

  return (
    <>
      {prototype ? <PrototypeVariantBar prototype={prototype} english={english} /> : null}
      {selectedId && useEcho && broadcastChannelKey ? (
        <SupportThreadSubscriber
          conversationId={selectedId}
          broadcastChannelKey={broadcastChannelKey}
          useEcho={useEcho}
          onThreadMessage={handleThreadMessage}
          onResubscribed={handleThreadResubscribed}
        />
      ) : null}

      {error ? (
        <div className="im-error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="im-secondary-btn" onClick={() => void loadConversations()}>
            {english ? 'Retry' : 'إعادة المحاولة'}
          </button>
        </div>
      ) : null}

      {PrototypeLayout ? (
        <PrototypeLayout
          inbox={buildPrototypeInbox({
            english, isAdmin, currentUserId,
            conversations, filteredConversations, loadingList, search, setSearch, statusFilter, setStatusFilter,
            selectedId, setSelectedId, activeConversation, messages, loadingThread, messagesEndRef, onOpenLightbox,
            isClaimedByMe, isClaimedByOther, isClosed, composerBlockedByClaim, busyAction,
            handleClaim, handleRelease, handleToggleStatus,
            body, setBody, imageFile, imagePreviewUrl, setImageFile, fileInputRef, sending, handleSend,
            proactiveOpen, openProactive, handleCancelProactive, customers,
            proactiveCustomerId, setProactiveCustomerId, proactiveSubject, setProactiveSubject,
            proactiveBody, setProactiveBody, startPhoto, startingProactive, handleStartProactive, prototype,
          })}
        />
      ) : (
      <div className="im-layout" data-mobile-view={selectedId ? 'thread' : 'list'}>
        <aside className="im-sidebar" aria-label={english ? 'Customer support inbox' : 'صندوق دعم الزبائن'}>
          <div className="im-sidebar-top">
            <div className="im-sidebar-actions">
              <button type="button" className="im-primary-btn" onClick={handleToggleProactive}>
                <Plus size={15} />
                <span>{english ? 'New support thread' : 'محادثة دعم جديدة'}</span>
              </button>
            </div>
            <div className="im-subtabs" role="group" aria-label={english ? 'Filter support status' : 'تصفية حالة الدعم'}>
              {['all', 'open', 'closed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className="im-subtab-btn"
                  aria-pressed={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all'
                    ? (english ? 'All' : 'الكل')
                    : st === 'open'
                      ? (english ? 'Open' : 'مفتوحة')
                      : (english ? 'Closed' : 'مغلقة')}
                </button>
              ))}
            </div>
            <input
              type="search"
              className="im-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={english ? 'Search support threads...' : 'بحث في دعم الزبائن...'}
              aria-label={english ? 'Search support threads' : 'بحث في دعم الزبائن'}
            />
          </div>

          {proactiveOpen ? (
            <form className="im-picker im-form-stack" onSubmit={handleStartProactive}>
              <p className="im-picker-title">
                {english ? 'Start proactive support thread' : 'بدء محادثة دعم مع زبون مسجّل'}
              </p>
              <select
                className="im-select"
                value={proactiveCustomerId}
                onChange={(e) => setProactiveCustomerId(e.target.value)}
                aria-label={english ? 'Select customer' : 'اختر الزبون'}
                required
              >
                <option value="">{english ? 'Choose registered customer...' : 'اختر زبوناً مسجّلاً...'}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.full_name} ({c.email})</option>
                ))}
              </select>
              <input
                type="text"
                className="im-search-input"
                value={proactiveSubject}
                onChange={(e) => setProactiveSubject(e.target.value)}
                placeholder={english ? 'Subject...' : 'الموضوع...'}
                aria-label={english ? 'Support subject' : 'موضوع الدعم'}
                required
              />
              <textarea
                className="im-textarea"
                rows={2}
                value={proactiveBody}
                onChange={(e) => setProactiveBody(e.target.value)}
                placeholder={english ? 'Initial message...' : 'الرسالة الأولى...'}
                aria-label={english ? 'Initial support message' : 'الرسالة الأولى للدعم'}
                required
              />
              <div className="im-thread-actions">
                <button type="submit" className="im-primary-btn" disabled={startingProactive}>
                  {english ? 'Start thread' : 'بدء المحادثة'}
                </button>
                <button type="button" className="im-secondary-btn" onClick={() => setProactiveOpen(false)}>
                  {english ? 'Cancel' : 'إلغاء'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="im-conv-list" role="list">
            {loadingList ? (
              <div className="im-empty-box" role="status">
                <p>{english ? 'Loading support inbox...' : 'جارٍ تحميل صندوق الدعم...'}</p>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="im-empty-box">
                <MessageSquare size={28} />
                <h2 className="im-empty-title">
                  {english ? 'No support conversations' : 'لا توجد محادثات دعم'}
                </h2>
                <p>
                  {english
                    ? 'Registered customer Contact Us messages and proactive support threads appear here.'
                    : 'تظهر هنا محادثات تواصل معنا للزبائن المسجّلين ومحادثات الدعم الاستباقية.'}
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const preview = conv.last_message?.body
                  || (conv.last_message?.attachments?.length
                    ? (english ? 'Image attachment' : 'صورة مرفقة')
                    : (english ? 'No messages yet' : 'لا توجد رسائل بعد'));
                const linkedText = linkedRecordLabel(conv.linked_record, english);

                return (
                  <div key={conv.id} role="listitem">
                    <button
                      type="button"
                      className="im-conv-item"
                      data-active={selectedId === conv.id ? 'true' : 'false'}
                      onClick={() => setSelectedId(conv.id)}
                    >
                      <div className="im-conv-top">
                        <span className="im-conv-name">{conv.customer?.full_name || conv.customer?.email || `#${conv.id}`}</span>
                        <span className="im-conv-time">{formatLatinTime(conv.last_message_at, english)}</span>
                      </div>
                      <span className="im-conv-role">{conv.subject}</span>
                      <div className="im-pill-row">
                        <span className="im-pill" data-tone={conv.status === 'closed' ? 'closed' : 'open'}>
                          {conv.status === 'closed' ? (english ? 'Closed' : 'مغلقة') : (english ? 'Open' : 'مفتوحة')}
                        </span>
                        {conv.claimed_by ? (
                          <span className="im-pill" data-tone="claimed">
                            {english ? `Claimed: ${conv.claimed_by.full_name}` : `مستلمة: ${conv.claimed_by.full_name}`}
                          </span>
                        ) : (
                          <span className="im-pill" data-tone="unclaimed">
                            {english ? 'Unclaimed' : 'غير مستلمة'}
                          </span>
                        )}
                        {linkedText ? (
                          <span className="im-pill" data-tone="link">{linkedText}</span>
                        ) : null}
                      </div>
                      <div className="im-conv-preview-row">
                        <p className="im-conv-preview">{preview}</p>
                        {conv.unread_count > 0 ? (
                          <span className="im-badge">{conv.unread_count}</span>
                        ) : null}
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <div className="im-thread-panel">
          {!activeConversation ? (
            <div className="im-empty-box">
              <MessageSquare size={32} />
              <h2 className="im-empty-title">
                {english ? 'Select a support conversation' : 'اختر محادثة دعم لعرضها'}
              </h2>
              <p>
                {english
                  ? 'Claim a thread to coordinate replies with the other support manager.'
                  : 'استلم المحادثة لتجنّب تضارب الردود مع مسؤول الدعم الآخر.'}
              </p>
            </div>
          ) : (
            <>
              <div className="im-thread-header">
                <div className="im-thread-peer">
                  <button
                    type="button"
                    className="im-secondary-btn im-back-btn"
                    onClick={() => setSelectedId(null)}
                    aria-label={english ? 'Back to support list' : 'العودة إلى قائمة الدعم'}
                  >
                    <BackIcon size={16} />
                  </button>
                  <div className="im-thread-peer-meta">
                    <div className="im-conv-name">{activeConversation.subject}</div>
                    <div className="im-conv-role">
                      {activeConversation.customer?.full_name} ({activeConversation.customer?.email})
                    </div>
                    <div className="im-pill-row im-thread-pill-row">
                      <span className="im-pill" data-tone={isClosed ? 'closed' : 'open'}>
                        {isClosed ? (english ? 'Closed' : 'مغلقة') : (english ? 'Open' : 'مفتوحة')}
                      </span>
                      {activeConversation.claimed_by ? (
                        <span className="im-pill" data-tone="claimed">
                          {english
                            ? `Claimed by ${activeConversation.claimed_by.full_name}`
                            : `مستلمة بواسطة ${activeConversation.claimed_by.full_name}`}
                        </span>
                      ) : (
                        <span className="im-pill" data-tone="unclaimed">
                          {english ? 'Unclaimed' : 'غير مستلمة'}
                        </span>
                      )}
                      {activeConversation.linked_record ? (
                        <span className="im-pill" data-tone="link">
                          {linkedRecordLabel(activeConversation.linked_record, english)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="im-thread-actions">
                  {!isClosed && !activeConversation.claimed_by ? (
                    <button
                      type="button"
                      className="im-primary-btn"
                      disabled={busyAction}
                      onClick={() => void handleClaim(false)}
                    >
                      {english ? 'Claim conversation' : 'استلام المحادثة'}
                    </button>
                  ) : null}
                  {!isClosed && isClaimedByOther && isAdmin ? (
                    <button
                      type="button"
                      className="im-secondary-btn"
                      disabled={busyAction}
                      onClick={() => void handleClaim(true)}
                    >
                      {english ? 'Take over' : 'تولّي الاستلام'}
                    </button>
                  ) : null}
                  {!isClosed && (isClaimedByMe || (isClaimedByOther && isAdmin)) ? (
                    <button
                      type="button"
                      className="im-secondary-btn"
                      disabled={busyAction}
                      onClick={() => void handleRelease()}
                    >
                      {english ? 'Release' : 'إلغاء الاستلام'}
                    </button>
                  ) : null}
                  {!isClosed && (!isClaimedByOther || isAdmin) ? (
                    <button
                      type="button"
                      className="im-secondary-btn"
                      disabled={busyAction}
                      onClick={() => void handleToggleStatus('closed')}
                    >
                      {english ? 'Close' : 'إغلاق'}
                    </button>
                  ) : null}
                  {isClosed ? (
                    <button
                      type="button"
                      className="im-primary-btn"
                      disabled={busyAction}
                      onClick={() => void handleToggleStatus('open')}
                    >
                      {english ? 'Reopen' : 'إعادة فتح'}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="im-messages" aria-live="polite">
                {loadingThread ? (
                  <div className="im-empty-box" role="status">
                    <p>{english ? 'Loading messages...' : 'جارٍ تحميل الرسائل...'}</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="im-empty-box">
                    <p>{english ? 'No messages in this support thread yet.' : 'لا توجد رسائل في محادثة الدعم بعد.'}</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isStaffMsg = msg.sender_role === 'support_team';
                    return (
                      <div key={msg.id} className="im-msg-row" data-own={isStaffMsg ? 'true' : 'false'}>
                        <div className="im-bubble">
                          {msg.body ? <p className="im-msg-text">{msg.body}</p> : null}
                          {(msg.attachments ?? []).map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              className="im-msg-image-btn"
                              aria-label={english
                                ? `Open image preview: ${att.original_name || 'Support attachment'}`
                                : `فتح معاينة الصورة: ${att.original_name || 'مرفق دعم'}`}
                              onClick={(e) => onOpenLightbox?.(att.url, e.currentTarget)}
                            >
                              <img
                                src={att.url}
                                alt={att.original_name || (english ? 'Support attachment' : 'مرفق دعم')}
                                className="im-msg-image"
                              />
                            </button>
                          ))}
                        </div>
                        <span className="im-msg-meta">
                          {msg.sender?.full_name || ''}
                          {isStaffMsg
                            ? (english ? ' (shown as Support Team)' : ' (يظهر كـ فريق الدعم)')
                            : ''}
                          {' · '}
                          {formatLatinTime(msg.created_at, english)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {composerBlockedByClaim ? (
                <div className="im-conflict-banner" role="status">
                  <span>
                    {english
                      ? `This conversation is claimed by ${activeConversation.claimed_by?.full_name}. Replies are locked to prevent conflicts.`
                      : `المحادثة مستلمة حالياً من ${activeConversation.claimed_by?.full_name}. الردود مقفلة لتجنّب التضارب.`}
                  </span>
                </div>
              ) : isClosed ? (
                <div className="im-conflict-banner" role="status">
                  <span>
                    {english
                      ? 'This conversation is closed. Reopen it to send a new reply, or wait for the customer to reply.'
                      : 'هذه المحادثة مغلقة. أعد فتحها لإرسال رد جديد، أو تُفتح تلقائياً عند رد الزبون.'}
                  </span>
                </div>
              ) : (
                <form className="im-composer" onSubmit={handleSend}>
                  {imagePreviewUrl ? (
                    <div className="im-attachment-preview">
                      <img src={imagePreviewUrl} alt={imageFile?.name || 'Preview'} className="im-attachment-thumb" />
                      <span>{imageFile?.name}</span>
                      <button
                        type="button"
                        className="im-secondary-btn"
                        aria-label={english ? 'Remove image' : 'إزالة الصورة'}
                        onClick={() => {
                          setImageFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : null}

                  <div className="im-composer-row">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="im-file-input"
                      aria-label={english ? 'Support attachment file' : 'ملف صورة الدعم'}
                      onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                    />
                    <button
                      type="button"
                      className="im-secondary-btn"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label={english ? 'Attach image' : 'إرفاق صورة'}
                    >
                      <ImagePlus size={18} />
                    </button>
                    <textarea
                      className="im-textarea"
                      rows={2}
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder={english ? 'Reply as Support Team...' : 'اكتب ردّاً باسم فريق الدعم...'}
                      aria-label={english ? 'Support reply text' : 'نص رد الدعم'}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend(e);
                        }
                      }}
                    />
                    <button
                      type="submit"
                      className="im-primary-btn"
                      disabled={sending || (!body.trim() && !imageFile)}
                    >
                      <Send size={16} />
                      <span>{english ? 'Send' : 'إرسال'}</span>
                    </button>
                  </div>
                </form>
              )}
              <div className="im-thread-footer">
                <span className="im-immutable-note">
                  <Lock size={12} />
                  <span>{english ? 'Immutable support record' : 'سجل دعم ثابت'}</span>
                </span>
              </div>
            </>
          )}
        </div>
      </div>
      )}
      {prototype ? <PrototypeBarSpacer /> : null}
    </>
  );
}

/** PROTOTYPE ONLY (#230): everything a layout needs, with the panel's actions and banners listed once. */
function buildPrototypeInbox(p) {
  const { english, isAdmin, activeConversation: active } = p;
  const claimedName = active?.claimed_by?.full_name;
  const open = active && !p.isClosed;
  const can = {
    claim: Boolean(open && !active.claimed_by),
    takeover: Boolean(open && p.isClaimedByOther && isAdmin),
    release: Boolean(open && (p.isClaimedByMe || (p.isClaimedByOther && isAdmin))),
    close: Boolean(open && (!p.isClaimedByOther || isAdmin)),
    reopen: Boolean(active && p.isClosed),
  };
  const act = {
    claim: () => void p.handleClaim(false),
    takeover: () => void p.handleClaim(true),
    release: () => void p.handleRelease(),
    close: () => void p.handleToggleStatus('closed'),
    reopen: () => void p.handleToggleStatus('open'),
  };
  const labels = {
    claim: english ? 'Claim conversation' : 'استلام المحادثة',
    takeover: english ? 'Take over' : 'تولّي الاستلام',
    release: english ? 'Release' : 'إلغاء الاستلام',
    close: english ? 'Close' : 'إغلاق',
    reopen: english ? 'Reopen' : 'إعادة فتح',
  };
  const primary = new Set(['claim', 'reopen']);
  const actions = ['claim', 'takeover', 'release', 'close', 'reopen']
    .filter((key) => can[key])
    .map((key) => ({ key, label: labels[key], primary: primary.has(key), run: act[key] }));

  let banner = null;
  if (active && p.composerBlockedByClaim) {
    banner = {
      kind: 'locked',
      text: english
        ? `This conversation is claimed by ${claimedName}. Replies are locked to prevent conflicts.`
        : `المحادثة مستلمة حالياً من ${claimedName}. الردود مقفلة لتجنّب التضارب.`,
    };
  } else if (active && p.isClosed) {
    banner = {
      kind: 'closed',
      text: english
        ? 'This conversation is closed. Reopen it to send a new reply, or wait for the customer to reply.'
        : 'هذه المحادثة مغلقة. أعد فتحها لإرسال رد جديد، أو تُفتح تلقائياً عند رد الزبون.',
    };
  }

  const counts = {
    all: p.conversations.length,
    open: p.conversations.filter((c) => c.status !== 'closed').length,
    closed: p.conversations.filter((c) => c.status === 'closed').length,
  };

  return {
    english,
    isAdmin,
    currentUserId: p.currentUserId,
    list: {
      items: p.filteredConversations,
      loading: p.loadingList,
      search: p.search,
      setSearch: p.setSearch,
      statusFilter: p.statusFilter,
      setStatusFilter: p.setStatusFilter,
      counts,
    },
    selectedId: p.selectedId,
    select: p.setSelectedId,
    active,
    thread: { messages: p.messages, loading: p.loadingThread, endRef: p.messagesEndRef, onOpenLightbox: p.onOpenLightbox },
    claim: {
      isClaimedByMe: p.isClaimedByMe,
      isClaimedByOther: p.isClaimedByOther,
      isClosed: p.isClosed,
      label: active?.claimed_by
        ? (english ? `Claimed by ${claimedName}` : `مستلمة بواسطة ${claimedName}`)
        : (english ? 'Unclaimed' : 'غير مستلمة'),
    },
    can,
    act,
    actions,
    banner,
    busy: p.busyAction,
    reply: {
      body: p.body,
      setBody: p.setBody,
      imageFile: p.imageFile,
      imagePreviewUrl: p.imagePreviewUrl,
      setImageFile: p.setImageFile,
      fileInputRef: p.fileInputRef,
      clearImage: () => {
        p.setImageFile(null);
        if (p.fileInputRef.current) p.fileInputRef.current.value = '';
      },
      sending: p.sending,
      send: p.handleSend,
    },
    start: {
      open: p.proactiveOpen,
      openForm: () => void p.openProactive(),
      cancel: p.handleCancelProactive,
      customers: p.customers,
      customerId: p.proactiveCustomerId,
      setCustomerId: p.setProactiveCustomerId,
      subject: p.proactiveSubject,
      setSubject: p.setProactiveSubject,
      body: p.proactiveBody,
      setBody: p.setProactiveBody,
      photo: p.startPhoto,
      submitting: p.startingProactive || p.prototype.state === 'sending',
      submit: p.handleStartProactive,
    },
    photoControl: p.prototype.photo,
    formatTime: (iso) => formatLatinTime(iso, english),
    linkedLabel: (record) => linkedRecordLabel(record, english),
  };
}
