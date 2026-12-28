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
import { matchesSupport } from './supportInbox/supportInboxText.js';
import { useStartPhoto } from './supportInbox/useStartPhoto.js';
import { focusFirstInvalid } from './focusFirstInvalid.mjs';
import { useUnsavedChanges } from './unsavedChanges.js';
import { useReplyDrafts } from './useReplyDrafts.js';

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
  openId = null,
  onOpen,
  recordOpener,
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
  // `notify` (#243, owner decisions 17.3 and Q52). A failed load shows the shared card where its list would be.
  const reportFailure = (message) => notify({ message, type: 'error' });

  const [conversations, setConversations] = useState([]);
  // The opened conversation stands in the address, so Back closes it and a reload finds it again.
  const selectedId = openId;
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [listError, setListError] = useState(null);
  const [threadError, setThreadError] = useState(null);
  const { body, setBody, image: imageFile, setImage: setImageFile, clear: clearReply, edited: replyEdited } = useReplyDrafts(selectedId);

  // «محادثة دعم جديدة»: a staff member starts a conversation with a registered customer.
  const [proactiveOpen, setProactiveOpen] = useState(false);
  const [customers, setCustomers] = useState(null);
  const [customersError, setCustomersError] = useState(null);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [proactiveCustomerId, setProactiveCustomerId] = useState('');
  const [proactiveSubject, setProactiveSubject] = useState('');
  const [proactiveBody, setProactiveBody] = useState('');
  // A conversation about one record, e.g. a custom order from the admin's board (#262):
  // `{ customerUserId, linkedType, linkedId, orderType }`. The server names it.
  const [proactiveLink, setProactiveLink] = useState(null);
  const [startingProactive, setStartingProactive] = useState(false);
  const [startErrors, setStartErrors] = useState({});
  const startFormRef = useRef(null);
  const startedIdRef = useRef(null);
  const startPhotoInputRef = useRef(null);
  const startPhoto = useStartPhoto(startPhotoInputRef);

  const selectedIdRef = useRef(selectedId);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  // How many changes were answered so far: a list asked for before one of them holds a conversation as it was.
  const changes = useRef(0);
  const loadConversations = useCallback(async function load(signal) {
    const before = changes.current;
    try {
      const data = await fetchSupportConversations({ signal });
      if (signal?.aborted) return;
      if (changes.current !== before) {
        await load(signal);
        return;
      }
      setConversations(data.conversations ?? []);
      onUnreadChange?.(Number(data.total_unread_count ?? 0));
      setListError(null);
    } catch (err) {
      if (!signal?.aborted) setListError(err);
    } finally {
      if (!signal?.aborted) setLoadingList(false);
    }
  }, [onUnreadChange]);

  const loadThread = useCallback(async (conversationId, signal) => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    // Another conversation can be open by the time the answer comes.
    const isCurrent = () => !signal?.aborted && Number(selectedIdRef.current) === Number(conversationId);
    setLoadingThread(true);
    try {
      const data = await fetchSupportConversation(conversationId, { signal });
      if (!isCurrent()) return;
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
      setThreadError(null);
      if (
        (data.conversation?.unread_count ?? 0) > 0
        && loadedMessages.length > 0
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
      if (isCurrent()) {
        setThreadError(err);
        // A failed refresh keeps the open messages; another conversation's never stay under this name.
        setMessages((prev) => prev.filter((item) => Number(item.conversation_id) === Number(conversationId)));
      }
    } finally {
      if (isCurrent()) setLoadingThread(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    const controller = new AbortController();
    loadConversations(controller.signal);
    return () => controller.abort();
  }, [loadConversations]);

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
    openProactive();
    // openProactive reads the customer list once; the effect runs per navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startForCustomer, startForType, startForId, startForOrderType, navNonce]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return undefined;
    }
    const controller = new AbortController();
    setThreadError(null);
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

  async function loadCustomers() {
    setCustomers(null);
    setLoadingCustomers(true);
    try {
      const data = await fetchSupportCustomers();
      setCustomers(data.customers ?? []);
      setCustomersError(null);
    } catch (err) {
      setCustomersError(err);
    } finally {
      setLoadingCustomers(false);
    }
  }

  function openProactive() {
    setProactiveOpen(true);
    if (!customers?.length) void loadCustomers();
  }

  function closeProactive() {
    setProactiveOpen(false);
    setStartErrors({});
    setProactiveCustomerId('');
    setProactiveSubject('');
    setProactiveBody('');
    startPhoto.clear();
    if (proactiveLink) {
      setProactiveLink(null);
      onStartForDone?.(startedIdRef.current);
    }
    startedIdRef.current = null;
  }

  // A linked conversation opens with its customer already chosen, so only typed text counts there.
  const startEdited = proactiveOpen && Boolean(
    proactiveBody.trim() || startPhoto.file || (!proactiveLink && (proactiveCustomerId || proactiveSubject.trim())),
  );
  const { requestClose: requestCloseProactive, closeSaved: closeProactiveSaved } = useUnsavedChanges(startEdited, closeProactive);

  /** Sets one start field and clears its error. */
  const startField = (name, set) => (value) => {
    set(value);
    setStartErrors((errors) => ({ ...errors, [name]: undefined }));
  };

  async function handleStartProactive(event) {
    event.preventDefault();
    if (startingProactive) return;
    const link = proactiveLink;
    // Text or a photo starts the conversation (owner decision, 2026-12-10).
    const errors = {
      customer: proactiveCustomerId ? undefined : (english ? 'Choose a customer.' : 'اختر العميل.'),
      subject: link || proactiveSubject.trim() ? undefined : (english ? 'Write the subject.' : 'اكتب الموضوع.'),
      body: proactiveBody.trim() || startPhoto.file ? undefined : (english ? 'Write the first message or attach a photo.' : 'اكتب الرسالة الأولى أو أرفق صورة.'),
    };
    setStartErrors(errors);
    if (Object.values(errors).some(Boolean)) {
      focusFirstInvalid(startFormRef);
      return;
    }
    setStartingProactive(true);
    try {
      const data = await startSupportConversation({
        customerUserId: Number(proactiveCustomerId),
        subject: link ? '' : proactiveSubject,
        body: proactiveBody,
        image: startPhoto.file,
        linkedType: link?.linkedType ?? null,
        linkedId: link?.linkedId ?? null,
      });
      const started = data.conversation;
      if (started) setConversations((prev) => [started, ...prev.filter((c) => c.id !== started.id)]);
      startedIdRef.current = started?.id ?? null;
      // The form goes first: it still holds what was sent, and opening a conversation asks before it drops typed text.
      closeProactiveSaved();
      // A conversation about a record opens as its start form leaves the address, in one step.
      if (started && !link) onOpen(started.id);
    } catch (err) {
      // The server's message is not shown for a linked conversation: it is English and
      // written for developers.
      if (link) {
        console.error('SupportInboxPanel.handleStartProactive: starting a linked conversation failed', { linkedType: link.linkedType, linkedId: link.linkedId, status: err?.status });
      }
      reportFailure(link
        ? (english ? 'The conversation was not started. Check the connection and try again.' : 'لم تبدأ المحادثة. تحقق من الاتصال ثم أعد المحاولة.')
        : err?.message || (english ? 'Failed to start support conversation.' : 'تعذّر بدء محادثة الدعم.'));
    } finally {
      setStartingProactive(false);
    }
  }

  function replaceConversation(changed) {
    changes.current += 1;
    setConversations((prev) => prev.map((c) => (c.id === changed.id ? changed : c)));
  }

  async function handleClaim(takeover = false) {
    if (!selectedId || busyAction) return;
    setBusyAction(true);
    try {
      const data = await claimSupportConversation(selectedId, { takeover });
      if (data.conversation) replaceConversation(data.conversation);
    } catch (err) {
      reportFailure(err?.message || (english ? 'Unable to claim conversation.' : 'تعذّر استلام المحادثة.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRelease() {
    if (!selectedId || busyAction) return;
    setBusyAction(true);
    try {
      const data = await releaseSupportConversation(selectedId);
      if (data.conversation) replaceConversation(data.conversation);
    } catch (err) {
      reportFailure(err?.message || (english ? 'Unable to release conversation.' : 'تعذّر إلغاء الاستلام.'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleStatus(nextStatus) {
    if (!selectedId || busyAction) return;
    setBusyAction(true);
    try {
      const data = await updateSupportConversationStatus(selectedId, nextStatus);
      if (data.conversation) replaceConversation(data.conversation);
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
    try {
      const data = await sendSupportMessage(selectedId, { body, image: imageFile });
      if (data.message && Number(selectedIdRef.current) === Number(selectedId)) {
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
      clearReply();
    } catch (err) {
      reportFailure(err?.message || (english ? 'Failed to send reply.' : 'تعذّر إرسال الرد.'));
    } finally {
      setSending(false);
    }
  }

  const filteredConversations = useMemo(() => {
    return search.trim() ? conversations.filter((conv) => matchesSupport(conv, search)) : conversations;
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
    filteredConversations, loadingList, listError, search, setSearch,
    retryList: () => { setLoadingList(true); void loadConversations(); },
    selectedId, onOpen, recordOpener, activeConversation,
    // While the next conversation loads, the one before it never stands under its name.
    messages: messages.filter((message) => Number(message.conversation_id) === selectedId),
    loadingThread, threadError, onOpenLightbox,
    retryThread: () => void loadThread(selectedId),
    isClaimedByMe, isClaimedByOther, isClosed, busyAction,
    handleClaim, handleRelease, handleToggleStatus,
    body, setBody, imageFile, setImageFile, replyEdited, sending, handleSend,
    proactiveOpen, openProactive, requestCloseProactive, customers, customersError, loadCustomers, loadingCustomers,
    proactiveCustomerId, setProactiveCustomerId: startField('customer', setProactiveCustomerId),
    proactiveSubject, setProactiveSubject: startField('subject', setProactiveSubject),
    proactiveBody, setProactiveBody: startField('body', setProactiveBody),
    startPhoto, startingProactive, startErrors, startEdited, handleStartProactive, proactiveLink,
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

      <SupportInboxLayout
        inbox={inbox}
        photoInputRef={startPhotoInputRef}
        startFormRef={startFormRef}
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
        : 'هذه المحادثة مغلقة. أعد فتحها لإرسال رد جديد، أو تُفتح تلقائياً عند رد العميل.',
    };
  }

  return {
    english,
    currentUserId: p.currentUserId,
    list: {
      items: p.filteredConversations,
      loading: p.loadingList,
      error: p.listError,
      retry: p.retryList,
      search: p.search,
      setSearch: p.setSearch,
    },
    selectedId: p.selectedId,
    select: p.onOpen,
    recordOpener: p.recordOpener,
    active,
    thread: {
      messages: p.messages,
      loading: p.loadingThread,
      error: p.threadError,
      retry: p.retryThread,
      onOpenLightbox: p.onOpenLightbox,
    },
    claim: { isClaimedByMe: p.isClaimedByMe },
    can,
    act,
    banner,
    busy: p.busyAction,
    reply: {
      body: p.body,
      setBody: p.setBody,
      imageFile: p.imageFile,
      setImageFile: p.setImageFile,
      edited: p.replyEdited,
      sending: p.sending,
      send: p.handleSend,
    },
    start: {
      open: p.proactiveOpen,
      openForm: p.openProactive,
      cancel: p.requestCloseProactive,
      edited: p.startEdited,
      customers: p.customers,
      customersError: p.customersError,
      retryCustomers: () => void p.loadCustomers(),
      loadingCustomers: p.loadingCustomers,
      customerId: p.proactiveCustomerId,
      setCustomerId: p.setProactiveCustomerId,
      subject: p.proactiveSubject,
      setSubject: p.setProactiveSubject,
      link: p.proactiveLink,
      body: p.proactiveBody,
      setBody: p.setProactiveBody,
      photo: p.startPhoto,
      submitting: p.startingProactive,
      errors: p.startErrors,
      submit: p.handleStartProactive,
    },
  };
}
