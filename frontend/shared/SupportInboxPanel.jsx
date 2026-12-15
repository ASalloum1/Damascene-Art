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
import SupportInboxLayout from './supportInbox/SupportInboxLayout.jsx';
import { useStartPhoto } from './supportInbox/useStartPhoto.js';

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
  startFor = null,
  onStartForDone,
  useEcho,
  onUnreadChange,
  onOpenLightbox,
  notify,
}) {
  const isAdmin = currentUserRole === 'admin';
  // Claim, release, status, reply and start failures are operation errors: the app's toast through
  // `notify` (#243, owner decisions 17.3 and Q52). Load failures keep the banner with its retry.
  const reportFailure = (message) => (notify ? notify({ message, type: 'error' }) : setError(message));

  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(() => (initialConversationId ? Number(initialConversationId) : null));
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState(null);
  const [body, setBody] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null);

  // «محادثة دعم جديدة»: a staff member starts a conversation with a registered customer.
  const [proactiveOpen, setProactiveOpen] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [proactiveCustomerId, setProactiveCustomerId] = useState('');
  const [proactiveSubject, setProactiveSubject] = useState('');
  const [proactiveBody, setProactiveBody] = useState('');
  // A conversation about one record, e.g. a custom order from the admin's board (#262):
  // `{ customerUserId, linkedType, linkedId, orderType }`. The server names it.
  const [proactiveLink, setProactiveLink] = useState(null);
  const [startingProactive, setStartingProactive] = useState(false);
  const [startError, setStartError] = useState(null);
  const startPhotoInputRef = useRef(null);
  const startPhoto = useStartPhoto(startPhotoInputRef);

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

  // Opening Messages to start a conversation about a record opens the start form for it.
  const startForCustomer = startFor?.customerUserId ?? null;
  const startForType = startFor?.linkedType ?? null;
  const startForId = startFor?.linkedId ?? null;
  const startForOrderType = startFor?.orderType ?? null;
  useEffect(() => {
    if (!startForCustomer || !startForType || !startForId) return;
    setProactiveLink({ linkedType: startForType, linkedId: startForId, orderType: startForOrderType });
    setProactiveCustomerId(String(startForCustomer));
    setProactiveSubject('');
    void openProactive();
    // openProactive reads the customer list once; the effect runs per navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startForCustomer, startForType, startForId, startForOrderType, navNonce]);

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

  async function openProactive() {
    setStartError(null);
    setProactiveOpen(true);
    if (customers.length === 0) {
      try {
        const data = await fetchSupportCustomers();
        setCustomers(data.customers ?? []);
      } catch (err) {
        setStartError(err?.message || (english ? 'Failed to load customers.' : 'تعذّر تحميل قائمة الزبائن.'));
      }
    }
  }

  function handleCancelProactive() {
    setProactiveOpen(false);
    setStartError(null);
    startPhoto.clear();
    if (proactiveLink) {
      setProactiveLink(null);
      setProactiveCustomerId('');
      onStartForDone?.(null);
    }
  }

  async function handleStartProactive(event) {
    event.preventDefault();
    // Text or a photo starts the conversation (owner decision, 2026-12-10).
    const link = proactiveLink;
    if (!proactiveCustomerId || (!link && !proactiveSubject.trim()) || (!proactiveBody.trim() && !startPhoto.file) || startingProactive) return;
    setStartingProactive(true);
    setStartError(null);
    try {
      const data = await startSupportConversation({
        customerUserId: Number(proactiveCustomerId),
        subject: link ? '' : proactiveSubject,
        body: proactiveBody,
        image: startPhoto.file,
        linkedType: link?.linkedType ?? null,
        linkedId: link?.linkedId ?? null,
      });
      if (data.conversation) {
        setConversations((prev) => [data.conversation, ...prev.filter((c) => c.id !== data.conversation.id)]);
        setSelectedId(data.conversation.id);
      }
      setProactiveOpen(false);
      setProactiveCustomerId('');
      setProactiveSubject('');
      setProactiveBody('');
      setProactiveLink(null);
      startPhoto.clear();
      if (link) onStartForDone?.(data.conversation?.id ?? null);
    } catch (err) {
      // The server's message is not shown for a linked conversation: it is English and
      // written for developers.
      if (link) {
        console.error('SupportInboxPanel.handleStartProactive: starting a linked conversation failed', { linkedType: link.linkedType, linkedId: link.linkedId, status: err?.status });
      }
      const message = link
        ? (english ? 'The conversation was not started. Check the connection and try again.' : 'لم تبدأ المحادثة. تحقق من الاتصال ثم أعد المحاولة.')
        : err?.message || (english ? 'Failed to start support conversation.' : 'تعذّر بدء محادثة الدعم.');
      if (notify) notify({ message, type: 'error' });
      else setStartError(message);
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
      reportFailure(err?.message || (english ? 'Unable to claim conversation.' : 'تعذّر استلام المحادثة.'));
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
      reportFailure(err?.message || (english ? 'Unable to release conversation.' : 'تعذّر إلغاء الاستلام.'));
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
      reportFailure(err?.message || (english ? 'Unable to update status.' : 'تعذّر تحديث حالة المحادثة.'));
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
      reportFailure(err?.message || (english ? 'Failed to send reply.' : 'تعذّر إرسال الرد.'));
    } finally {
      setSending(false);
    }
  }

  function clearReplyImage() {
    setImageFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function openReplyPicker() {
    fileInputRef.current?.click();
  }

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => [
      conv.subject,
      conv.customer?.full_name,
      conv.customer?.email,
      conv.claimed_by?.full_name,
      conv.last_message?.body,
    ].join(' ').toLowerCase().includes(q));
  }, [conversations, search]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const claimedById = activeConversation?.claimed_by?.id ?? null;
  const isClaimedByMe = claimedById !== null && Number(claimedById) === Number(currentUserId);
  const isClaimedByOther = claimedById !== null && !isClaimedByMe;
  const isClosed = activeConversation?.status === 'closed';

  const inbox = buildInbox({
    english, isAdmin, currentUserId,
    filteredConversations, loadingList, search, setSearch,
    selectedId, setSelectedId, activeConversation, messages, loadingThread, onOpenLightbox,
    isClaimedByMe, isClaimedByOther, isClosed, busyAction,
    handleClaim, handleRelease, handleToggleStatus,
    body, setBody, imageFile, imagePreviewUrl, setImageFile, clearReplyImage, openReplyPicker, sending, handleSend,
    proactiveOpen, openProactive, handleCancelProactive, customers,
    proactiveCustomerId, setProactiveCustomerId, proactiveSubject, setProactiveSubject,
    proactiveBody, setProactiveBody, startPhoto, startingProactive, startError, handleStartProactive, proactiveLink,
  });

  return (
    <>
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

      <SupportInboxLayout
        inbox={inbox}
        endRef={messagesEndRef}
        replyFileInputRef={fileInputRef}
        photoInputRef={startPhotoInputRef}
      />
    </>
  );
}

/** What the layout reads, with who may claim, take over, release, close and reopen decided once. */
function buildInbox(p) {
  const { english, isAdmin, activeConversation: active } = p;
  const claimedName = active?.claimed_by?.full_name;
  const open = active && !p.isClosed;
  const composerBlockedByClaim = p.isClaimedByOther && !isAdmin;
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

  let banner = null;
  if (active && composerBlockedByClaim) {
    banner = {
      kind: 'locked',
      text: english
        ? <>This conversation is claimed by <bdi>{claimedName}</bdi>. Replies are locked to prevent conflicts.</>
        : <>المحادثة مستلمة حالياً من <bdi>{claimedName}</bdi>. الردود مقفلة لتجنّب التضارب.</>,
    };
  } else if (active && p.isClosed) {
    banner = {
      kind: 'closed',
      text: english
        ? 'This conversation is closed. Reopen it to send a new reply, or wait for the customer to reply.'
        : 'هذه المحادثة مغلقة. أعد فتحها لإرسال رد جديد، أو تُفتح تلقائياً عند رد الزبون.',
    };
  }

  return {
    english,
    currentUserId: p.currentUserId,
    list: {
      items: p.filteredConversations,
      loading: p.loadingList,
      search: p.search,
      setSearch: p.setSearch,
    },
    selectedId: p.selectedId,
    select: p.setSelectedId,
    active,
    thread: { messages: p.messages, loading: p.loadingThread, onOpenLightbox: p.onOpenLightbox },
    claim: { isClaimedByMe: p.isClaimedByMe },
    can,
    act,
    banner,
    busy: p.busyAction,
    reply: {
      body: p.body,
      setBody: p.setBody,
      imageFile: p.imageFile,
      imagePreviewUrl: p.imagePreviewUrl,
      setImageFile: p.setImageFile,
      clearImage: p.clearReplyImage,
      openPicker: p.openReplyPicker,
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
      link: p.proactiveLink,
      body: p.proactiveBody,
      setBody: p.setProactiveBody,
      photo: p.startPhoto,
      submitting: p.startingProactive,
      error: p.startError,
      submit: p.handleStartProactive,
    },
  };
}
