import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, WifiOff, X } from 'lucide-react';
import TruncatedValue from './TruncatedValue.jsx';
import StaffDialogClose from './StaffDialogClose.jsx';
import { useAuthPreferences } from './authPreferencesContext.js';
import {
  fetchInternalContacts,
  fetchInternalConversation,
  fetchInternalConversations,
  fetchSupportConversations,
  markInternalConversationRead,
  sendInternalMessage,
  startInternalConversation,
} from './internalMessagingApi.mjs';
import FulfillmentMessagesPanel from './FulfillmentMessagesPanel.jsx';
import ConversationBar from './ConversationBar.jsx';
import LoadFailure from './LoadFailure.jsx';
import dialogStyles from './supportInbox/SupportInboxLayout.module.css';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { countWords } from './countWords.mjs';
import { holdsWords } from './searchText.mjs';
import { toLatinDigits } from './toLatinDigits.mjs';
import { ReplyComposer } from './replyComposer/ReplyComposer.jsx';
import SupportInboxPanel from './SupportInboxPanel.jsx';
import { useReplyDrafts } from './useReplyDrafts.js';
import { BackToList, ConversationRow, Talk, TalkHead } from './messages/Conversation.jsx';
import EmptyList from './ui/EmptyList.jsx';
import EmptyState from './ui/EmptyState.jsx';
import Tabs from './ui/Tabs.jsx';
import './InternalMessagesWorkspace.css';
import PageHead from './staffShell/PageHead.jsx';
import PageActions from './ui/PageActions.jsx';
import ui from './ui/controls.module.css';

function roleLabel(role, storeName, english) {
  if (role === 'admin') return english ? 'Stores Manager' : 'مدير المتاجر';
  if (role === 'online-manager') return english ? 'Online manager' : 'مدير متجر إلكتروني';
  if (role === 'store-manager') {
    const base = english ? 'Store manager' : 'مدير متجر';
    return storeName ? <>{base} (<bdi>{storeName}</bdi>)</> : base;
  }
  return role || '';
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

function ActiveConversationSubscriber({
  conversationId,
  broadcastChannelKey,
  useEcho,
  onIncomingMessage,
  onResubscribed,
}) {
  const callbackRef = useRef(onIncomingMessage);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    callbackRef.current = onIncomingMessage;
  }, [onIncomingMessage]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `internal-conversations.${conversationId}.${broadcastChannelKey}`,
    '.internal.message.sent',
    (payload) => {
      if (payload?.message) {
        callbackRef.current(payload.message);
      }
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

function WorkspaceSupportInboxSubscriber({
  broadcastChannelKey,
  useEcho,
  onInboxEvent,
  onResubscribed,
}) {
  const callbackRef = useRef(onInboxEvent);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    callbackRef.current = onInboxEvent;
  }, [onInboxEvent]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `support-inbox.${broadcastChannelKey}`,
    '.support.conversation.updated',
    (payload) => {
      callbackRef.current(payload);
    },
    [broadcastChannelKey],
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
  }, [channel, broadcastChannelKey]);

  return null;
}

// Reports the Echo connection status to the workspace. It is mounted only while the app passes the
// hook (Echo configured), so the hook is never called conditionally (#243). A layout effect reports
// before paint (React docs, useLayoutEffect: https://react.dev/reference/react/useLayoutEffect), so
// the status pill does not flash "disconnected" on an open connection.
function ConnectionStatusReporter({ useConnectionStatus, onChange }) {
  const status = useConnectionStatus();

  useLayoutEffect(() => {
    onChange(status);
  }, [status, onChange]);

  useLayoutEffect(() => () => onChange('disconnected'), [onChange]);

  return null;
}

const DOWN_AFTER = 6_000;

/** Says that new messages do not come by themselves, only once the line has been down for a while; else the reader alone hears that it is up. */
function ConnectionNote({ english, connected }) {
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (connected) return undefined;
    const timer = setTimeout(() => setDown(true), DOWN_AFTER);
    return () => { clearTimeout(timer); setDown(false); };
  }, [connected]);
  if (connected) return <span className="visually-hidden" role="status">{english ? 'Live connected' : 'متصل لحظياً'}</span>;
  if (!down) return null;
  return (
    <span className="im-line-down" role="status">
      <WifiOff size={16} aria-hidden="true" />
      {english ? 'Not live now. Reload to see new messages.' : 'الاتصال المباشر منقطع. حدّث الصفحة لترى الجديد.'}
    </span>
  );
}

// As in the staff Modal, wrap Tab in both directions. The native dialog
// makes the rest of the page inert and restores the trigger on close.
function handlePickerKeyDown(event) {
  const dialog = event.currentTarget;
  if (event.key === 'Escape') {
    event.preventDefault();
    dialog.close();
  } else if (event.key === 'Tab') {
    const controls = dialog.querySelectorAll('button:enabled, input:enabled');
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
}

export default function InternalMessagesWorkspace({
  currentUserId,
  currentUserRole,
  broadcastChannelKey = null,
  initialConversationId = null,
  initialTab = 'internal',
  initialSection = 'direct',
  task = null,
  navNonce = 0,
  supportStartFor = null,
  onSupportStartForDone,
  useEcho,
  useConnectionStatus,
  onTotalUnreadChange,
  onNavigate,
  onFilterChange,
  recordPage,
  notify,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  // A failed start or send is an operation error: the app's toast through `notify` (#243, owner decisions
  // 17.3 and Q52). A failed load shows the shared card where its list would be.
  const reportFailure = (message) => notify({ message, type: 'error' });
  const showSupportTab = currentUserRole === 'admin' || currentUserRole === 'online-manager';

  // Both come from the address, so a refresh or a shared link opens the same list.
  const activeTab = showSupportTab && initialTab === 'support' ? 'support' : 'internal';
  const internalSection = initialSection === 'fulfillment' ? 'fulfillment' : 'direct';
  const [conversations, setConversations] = useState([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);
  // The opened conversation stands in the address, so Back closes it and a reload finds it again.
  const openId = Number(initialConversationId) || null;
  const selectedId = activeTab === 'internal' && internalSection === 'direct' ? openId : null;
  const openConversation = useCallback((id) => onFilterChange({ conversation: null, conversationId: id }), [onFilterChange]);
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [contacts, setContacts] = useState(null);
  const [contactError, setContactError] = useState(null);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const pickerRef = useRef(null);
  const [contactSearch, setContactSearch] = useState('');
  const { body, setBody, image: imageFile, setImage: setImageFile, clear: clearReply, edited: replyEdited } = useReplyDrafts(selectedId);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [listError, setListError] = useState(null);
  const [threadError, setThreadError] = useState(null);
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const lightboxTriggerRef = useRef(null);
  const lightboxCloseBtnRef = useRef(null);
  // null until the reporter's first status: the catch-up below only follows a later reconnect.
  const [connectionStatus, setConnectionStatus] = useState(null);

  const openLightbox = useCallback((url, triggerEl = null) => {
    lightboxTriggerRef.current = triggerEl || (typeof document !== 'undefined' ? document.activeElement : null);
    setLightboxUrl(url);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxUrl(null);
    const trigger = lightboxTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => {
        if (trigger.isConnected) trigger.focus();
      });
    }
  }, []);

  useEffect(() => {
    if (!lightboxUrl) return undefined;
    const rafId = requestAnimationFrame(() => {
      lightboxCloseBtnRef.current?.focus();
    });
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        lightboxCloseBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxUrl, closeLightbox]);
  const isConnected = connectionStatus === 'connected';

  const totalUnreadRef = useRef(0);
  const supportUnreadRef = useRef(0);
  const activeTabRef = useRef(activeTab);
  const internalSectionRef = useRef(internalSection);
  const selectedIdRef = useRef(selectedId);
  const identityTokenRef = useRef(`${currentUserId || ''}:${broadcastChannelKey || ''}`);
  const listAbortRef = useRef(null);
  const threadAbortRef = useRef(null);
  const prevConnectionStatusRef = useRef(connectionStatus);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    internalSectionRef.current = internalSection;
  }, [internalSection]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    identityTokenRef.current = `${currentUserId || ''}:${broadcastChannelKey || ''}`;
    listAbortRef.current?.abort();
    threadAbortRef.current?.abort();
  }, [currentUserId, broadcastChannelKey]);

  const isDirectThreadDisplayed = useCallback((conversationId) => (
    activeTabRef.current === 'internal'
    && internalSectionRef.current === 'direct'
    && Number(selectedIdRef.current) === Number(conversationId)
    && (typeof document === 'undefined' || document.visibilityState === 'visible')
  ), []);

  const publishCombinedUnread = useCallback((nextInternal, nextSupport) => {
    totalUnreadRef.current = nextInternal;
    supportUnreadRef.current = nextSupport;
    const combined = nextInternal + nextSupport;
    onTotalUnreadChange?.(combined);
    window.dispatchEvent(new CustomEvent('internal-messages-unread-updated', { detail: { total: combined } }));
  }, [onTotalUnreadChange]);

  const notifyUnreadChanged = useCallback((nextTotal) => {
    setTotalUnread(nextTotal);
    publishCombinedUnread(nextTotal, supportUnreadRef.current);
  }, [publishCombinedUnread]);

  const handleSupportUnreadChange = useCallback((nextSupport) => {
    setSupportUnread(nextSupport);
    publishCombinedUnread(totalUnreadRef.current, nextSupport);
  }, [publishCombinedUnread]);

  const refreshSupportUnreadCount = useCallback(async (signal) => {
    if (!showSupportTab) return;
    const identityAtStart = identityTokenRef.current;
    try {
      const data = await fetchSupportConversations({ signal });
      if (signal?.aborted || identityTokenRef.current !== identityAtStart) return;
      handleSupportUnreadChange(Number(data?.total_unread_count ?? 0));
    } catch {
      // Ignore transient badge refresh errors; active SupportInboxPanel surfaces full errors.
    }
  }, [showSupportTab, handleSupportUnreadChange]);

  const loadConversations = useCallback(async (signal) => {
    const identityAtStart = identityTokenRef.current;
    try {
      const data = await fetchInternalConversations({ signal });
      if (signal?.aborted || identityTokenRef.current !== identityAtStart) return;
      const items = data.conversations ?? [];
      setConversations(items);
      notifyUnreadChanged(Number(data.total_unread_count ?? 0));
      setListError(null);
    } catch (err) {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) setListError(err);
    } finally {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) setLoadingList(false);
    }
  }, [notifyUnreadChanged]);

  const loadThread = useCallback(async (conversationId, signal) => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    const identityAtStart = identityTokenRef.current;
    // Another conversation or account can be open by the time the answer comes.
    const isCurrent = () => !signal?.aborted && identityTokenRef.current === identityAtStart
      && Number(selectedIdRef.current) === Number(conversationId);
    setLoadingThread(true);
    try {
      const data = await fetchInternalConversation(conversationId, { signal });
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
      if ((data.conversation?.unread_count ?? 0) > 0 && isDirectThreadDisplayed(conversationId)) {
        const lastId = loadedMessages.at(-1)?.id ?? null;
        const readResult = await markInternalConversationRead(conversationId, lastId);
        if (!signal?.aborted && identityTokenRef.current === identityAtStart) {
          setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
          notifyUnreadChanged(Number(readResult.total_unread_count ?? 0));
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
  }, [isDirectThreadDisplayed, notifyUnreadChanged]);

  const triggerAuthoritativeCatchUp = useCallback(() => {
    listAbortRef.current?.abort();
    const listController = new AbortController();
    listAbortRef.current = listController;
    void loadConversations(listController.signal);
    if (showSupportTab) {
      if (activeTabRef.current === 'support') {
        window.dispatchEvent(new Event('support-messages-refresh'));
      } else {
        void refreshSupportUnreadCount(listController.signal);
      }
    }
    if (activeTabRef.current === 'internal' && internalSectionRef.current === 'direct' && selectedIdRef.current) {
      threadAbortRef.current?.abort();
      const threadController = new AbortController();
      threadAbortRef.current = threadController;
      void loadThread(selectedIdRef.current, threadController.signal);
    }
  }, [loadConversations, loadThread, refreshSupportUnreadCount, showSupportTab]);

  useEffect(() => {
    const controller = new AbortController();
    loadConversations(controller.signal);
    if (showSupportTab) {
      void refreshSupportUnreadCount(controller.signal);
    }
    return () => controller.abort();
  }, [loadConversations, showSupportTab, refreshSupportUnreadCount]);

  useEffect(() => {
    if (!selectedId || activeTab !== 'internal' || internalSection !== 'direct') {
      if (!selectedId) setMessages([]);
      return undefined;
    }
    const controller = new AbortController();
    setThreadError(null);
    loadThread(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId, activeTab, internalSection, loadThread]);

  // Catch up via authoritative REST after transport reconnect or returning to a visible document.
  useEffect(() => {
    const prev = prevConnectionStatusRef.current;
    prevConnectionStatusRef.current = connectionStatus;
    if (connectionStatus === 'connected' && prev && prev !== 'connected') {
      triggerAuthoritativeCatchUp();
    }
  }, [connectionStatus, triggerAuthoritativeCatchUp]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerAuthoritativeCatchUp();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [triggerAuthoritativeCatchUp]);

  // Refresh conversations when a real-time notification arrives for this user.
  useEffect(() => {
    const handleRefresh = () => {
      void loadConversations();
      if (showSupportTab && activeTabRef.current !== 'support') {
        void refreshSupportUnreadCount();
      }
    };
    window.addEventListener('internal-messages-refresh', handleRefresh);
    return () => window.removeEventListener('internal-messages-refresh', handleRefresh);
  }, [loadConversations, refreshSupportUnreadCount, showSupportTab]);

  const handleWorkspaceSupportInboxEvent = useCallback((payload) => {
    if (activeTabRef.current === 'support') {
      window.dispatchEvent(new CustomEvent('support-messages-refresh', { detail: payload }));
    } else {
      void refreshSupportUnreadCount();
    }
  }, [refreshSupportUnreadCount]);

  const handleIncomingRealtimeMessage = useCallback((incomingMessage) => {
    const identityAtStart = identityTokenRef.current;
    setMessages((prev) => dedupeMessages([...prev, incomingMessage]));
    const isFromOther = Number(incomingMessage.sender_user_id) !== Number(currentUserId);
    const displayedNow = isDirectThreadDisplayed(incomingMessage.conversation_id);

    setConversations((prev) => {
      const updated = prev.map((c) => (
        c.id === incomingMessage.conversation_id
          ? {
            ...c,
            last_message: incomingMessage,
            last_message_at: incomingMessage.created_at,
            unread_count: isFromOther && !displayedNow ? Number(c.unread_count ?? 0) + 1 : c.unread_count,
          }
          : c
      ));
      return updated.sort((a, b) => {
        const ta = a.last_message_at ? Date.parse(a.last_message_at) : 0;
        const tb = b.last_message_at ? Date.parse(b.last_message_at) : 0;
        return tb - ta || b.id - a.id;
      });
    });

    if (isFromOther) {
      if (displayedNow) {
        markInternalConversationRead(incomingMessage.conversation_id, incomingMessage.id)
          .then((readResult) => {
            if (identityTokenRef.current !== identityAtStart) return;
            setConversations((prev) => prev.map((c) => (
              c.id === incomingMessage.conversation_id ? { ...c, unread_count: 0 } : c
            )));
            notifyUnreadChanged(Number(readResult.total_unread_count ?? 0));
            window.dispatchEvent(new Event('system-notifications-updated'));
          })
          .catch(() => {});
      } else {
        void loadConversations();
      }
    }
  }, [currentUserId, isDirectThreadDisplayed, loadConversations, notifyUnreadChanged]);

  async function loadContacts() {
    setContacts(null);
    setLoadingContacts(true);
    try {
      const data = await fetchInternalContacts();
      setContacts(data.contacts ?? []);
      setContactError(null);
    } catch (err) {
      setContactError(err);
    } finally {
      setLoadingContacts(false);
    }
  }

  function openManagerPicker(event) {
    if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
    event.currentTarget.focus();
    pickerRef.current.showModal();
    pickerRef.current.querySelector('input').focus();
    if (!contacts?.length) void loadContacts();
  }

  async function handleStartConversation(recipientUserId) {
    try {
      const data = await startInternalConversation(recipientUserId);
      const conv = data.conversation;
      if (!conv) return;
      setConversations((prev) => (
        prev.some((c) => c.id === conv.id)
          ? prev.map((c) => (c.id === conv.id ? conv : c))
          : [conv, ...prev]
      ));
      pickerRef.current?.close();
      openConversation(conv.id);
    } catch (err) {
      pickerRef.current?.close();
      reportFailure(err?.message || (english ? 'Unable to start conversation.' : 'تعذّر بدء المحادثة.'));
    }
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!selectedId || sending) return;
    if (!body.trim() && !imageFile) return;

    setSending(true);
    try {
      const data = await sendInternalMessage(selectedId, { body, image: imageFile });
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
      reportFailure(err?.message || (english ? 'Failed to send message.' : 'تعذّر إرسال الرسالة.'));
    } finally {
      setSending(false);
    }
  }

  const filteredConversations = useMemo(() => {
    if (!search.trim()) return conversations;
    return conversations.filter(({ peer, last_message: last }) => holdsWords([peer?.full_name, peer?.email, last?.body], search));
  }, [conversations, search]);

  const filteredContacts = useMemo(() => {
    if (!contacts) return [];
    return contacts.filter((c) => holdsWords([c.full_name, c.email, c.store_name], contactSearch));
  }, [contacts, contactSearch]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const lang = english ? 'en' : 'ar';
  const backLabel = english ? 'Back to conversations' : 'العودة إلى المحادثات';
  const isOwn = (message) => Number(message.sender_user_id) === Number(currentUserId);
  // «رسائل مهام التجهيز» is a list of its own beside the two; its address stays the section of the internal messages.
  const part = activeTab === 'internal' && internalSection === 'fulfillment' ? 'fulfillment' : activeTab;
  const openPart = (id) => onFilterChange({
    tab: id === 'support' ? 'support' : 'internal',
    section: id === 'fulfillment' ? 'fulfillment' : null,
    conversation: null,
    conversationId: null,
    task: null,
    startOrder: null,
    startCustomer: null,
    startOrderType: null,
  });
  const recordOpener = (record) => {
    const page = recordPage?.(record);
    return page ? () => onNavigate(...page) : null;
  };
  const unreadFirst = [...filteredConversations].sort((a, b) => (b.unread_count > 0) - (a.unread_count > 0));
  const unreadConversations = conversations.filter((conv) => conv.unread_count > 0);
  const parts = [
    ['internal', english ? 'Internal conversations' : 'المحادثات الداخلية', totalUnread],
    ['fulfillment', english ? 'Fulfillment tasks' : 'رسائل مهام التجهيز', 0],
    ...(showSupportTab ? [['support', english ? 'Customer support' : 'دعم العملاء', supportUnread]] : []),
  ];

  return (
    <section className="im-shell" lang={lang} dir={english ? 'ltr' : 'rtl'} aria-label={english ? 'Messages' : 'الرسائل'}>
      {useConnectionStatus ? (
        <ConnectionStatusReporter useConnectionStatus={useConnectionStatus} onChange={setConnectionStatus} />
      ) : null}

      {selectedId && useEcho && broadcastChannelKey ? (
        <ActiveConversationSubscriber
          conversationId={selectedId}
          broadcastChannelKey={broadcastChannelKey}
          useEcho={useEcho}
          onIncomingMessage={handleIncomingRealtimeMessage}
          onResubscribed={triggerAuthoritativeCatchUp}
        />
      ) : null}

      {showSupportTab && useEcho && broadcastChannelKey ? (
        <WorkspaceSupportInboxSubscriber
          broadcastChannelKey={broadcastChannelKey}
          useEcho={useEcho}
          onInboxEvent={handleWorkspaceSupportInboxEvent}
          onResubscribed={triggerAuthoritativeCatchUp}
        />
      ) : null}

      <PageHead help={activeTab === 'support'
        ? (english
          ? 'Registered customers\' support conversations. Claim one before replying so replies do not clash. A sent message can no longer be changed or deleted.'
          : 'محادثات دعم العملاء المسجّلين. استلم المحادثة قبل الرد حتى لا تتضارب الردود. الرسالة المرسلة لا تُعدّل ولا تُحذف.')
        : (english
          ? 'Private manager-to-manager conversations with instant delivery. A sent message can no longer be changed or deleted.'
          : 'محادثات خاصة بين المدراء تصل فوراً. الرسالة المرسلة لا تُعدّل ولا تُحذف.')} />

      <Tabs
        className="im-parts"
        label={english ? 'Message sections' : 'أقسام الرسائل'}
        activeTab={part}
        onChange={openPart}
        panelId={() => 'messages-panel'}
        tabId={(id) => `messages-tab-${id}`}
        end={<PageActions><ConnectionNote english={english} connected={isConnected} /></PageActions>}
        tabs={parts.map(([id, label, unread]) => ({
          id,
          label,
          alert: true,
          count: unread > 0 ? unread : null,
          countLabel: countWords('unreadMessage', unread, lang),
        }))}
      />

      <div role="tabpanel" id="messages-panel" className="im-panel" aria-labelledby={`messages-tab-${part}`}>
      {part === 'support' ? (
        <SupportInboxPanel
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          broadcastChannelKey={broadcastChannelKey}
          english={english}
          notify={notify}
          openId={openId}
          onOpen={openConversation}
          recordOpener={recordOpener}
          navNonce={navNonce}
          startFor={supportStartFor}
          onStartForDone={onSupportStartForDone}
          useEcho={useEcho}
          onUnreadChange={handleSupportUnreadChange}
          onOpenLightbox={openLightbox}
        />
      ) : part === 'fulfillment' ? (
        <FulfillmentMessagesPanel
          currentUserId={currentUserId}
          broadcastChannelKey={broadcastChannelKey}
          useEcho={useEcho}
          english={english}
          notify={notify}
          openId={Number(task) || null}
          onOpen={(id) => onFilterChange({ task: id })}
          onNavigate={onNavigate}
        />
      ) : (
        <div className="im-layout" data-mobile-view={selectedId ? 'thread' : 'list'} data-edited={replyEdited}>
          <section className="im-sidebar" aria-label={english ? 'Internal conversations list' : 'قائمة المحادثات الداخلية'}>
            <ConversationBar
              search={search}
              onSearch={setSearch}
              placeholder={english ? 'Search internal conversations…' : 'بحث في المحادثات الداخلية…'}
              searchLabel={english ? 'Search internal conversations' : 'بحث في المحادثات الداخلية'}
              onStart={openManagerPicker}
              startLabel={english ? 'New conversation' : 'محادثة جديدة'}
            />

            <dialog
              ref={pickerRef}
              className={dialogStyles.dialog}
              data-staff-popup=""
              aria-labelledby="manager-picker-title"
              onClose={() => setContactSearch('')}
              onKeyDown={handlePickerKeyDown}
              onClick={(event) => {
                if (event.target === event.currentTarget) event.currentTarget.close();
              }}
            >
              <div className={dialogStyles.dialogHeader} data-staff-dialog-header="accent">
                <h2 id="manager-picker-title" className={dialogStyles.dialogTitle}>
                  {english ? 'Choose an active manager' : 'اختر مديراً نشطاً'}
                </h2>
                <StaffDialogClose label={english ? 'Close' : 'إغلاق'} onClose={() => pickerRef.current.close()} />
              </div>
              <div className="im-picker" role="group" aria-label={english ? 'Start a private conversation' : 'بدء محادثة خاصة'}>
                <input
                  dir="auto"
                  type="search"
                  className={ui.field}
                  name="managerSearch"
                  autoComplete="off"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  onKeyDown={(e) => {
                    // The search left one manager: Enter takes them.
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing || filteredContacts.length !== 1) return;
                    e.preventDefault();
                    void handleStartConversation(filteredContacts[0].id);
                  }}
                  placeholder={english ? 'Filter managers…' : 'تصفية المدراء…'}
                  aria-label={english ? 'Filter managers' : 'تصفية المدراء'}
                />
                <div className="im-contact-list">
                  {contactError ? (
                    <LoadFailure
                      inPanel
                      compact
                      title={english ? 'Could not load the managers' : 'تعذّر تحميل المدراء'}
                      cause={apiErrorMessage(contactError, { lang })}
                      onRetry={() => void loadContacts()}
                      retrying={loadingContacts}
                    />
                  ) : !contacts ? (
                    <p className="im-talk-note" role="status">{english ? 'Loading managers…' : 'جارٍ تحميل المدراء…'}</p>
                  ) : filteredContacts.length === 0 ? (
                    <p className="im-talk-note" role="status">
                      {contacts.length > 0
                        ? (english ? 'No managers match your search' : 'لا يوجد مدراء مطابقون للبحث')
                        : (english ? 'No active managers available.' : 'لا يوجد مدراء نشطون متاحون.')}
                    </p>
                  ) : (
                    filteredContacts.map((contact) => (
                      <button
                        key={contact.id}
                        type="button"
                        className="im-contact-btn"
                        onClick={() => void handleStartConversation(contact.id)}
                      >
                        <strong><bdi>{toLatinDigits(contact.full_name || contact.email || '')}</bdi></strong>
                        <span>{roleLabel(contact.role, toLatinDigits(contact.store_name || ''), english)}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </dialog>
            <div className="im-conv-list">
              {listError ? (
                <LoadFailure
                  inPanel
                  compact
                  title={english ? 'Could not load the conversations' : 'تعذّر تحميل المحادثات'}
                  cause={apiErrorMessage(listError, { lang })}
                  onRetry={() => { setLoadingList(true); void loadConversations(); }}
                  retrying={loadingList}
                />
              ) : null}
              {unreadFirst.length > 0 ? (
                <div role="list">
                  {unreadFirst.map((conv) => (
                    <ConversationRow
                      key={conv.id}
                      english={english}
                      name={conv.peer?.full_name
                        ? <TruncatedValue>{conv.peer.full_name}</TruncatedValue>
                        : <TruncatedValue dir="ltr">{conv.peer?.email || `#${conv.id}`}</TruncatedValue>}
                      second={<TruncatedValue>{roleLabel(conv.peer?.role, conv.peer?.store_name, english)}</TruncatedValue>}
                      at={conv.last_message_at}
                      last={conv.last_message}
                      speaker={conv.last_message && isOwn(conv.last_message) ? (english ? 'You' : 'أنت') : null}
                      unread={conv.unread_count}
                      open={selectedId === conv.id}
                      onOpen={() => openConversation(conv.id)}
                    />
                  ))}
                </div>
              ) : listError ? null : loadingList ? (
                <p className="im-talk-note" role="status">{english ? 'Loading conversations…' : 'جارٍ تحميل المحادثات…'}</p>
              ) : (
                <EmptyList
                  icon={MessageSquare}
                  english={english}
                  filtered={Boolean(search.trim())}
                  noMatch={english ? 'No conversations match your search' : 'لا توجد محادثات مطابقة للبحث'}
                  onClear={() => setSearch('')}
                  none={english ? 'No internal conversations yet' : 'لا توجد محادثات داخلية بعد'}
                  actionLabel={english ? 'Write to a colleague' : 'اكتب لزميل'}
                  onAction={openManagerPicker}
                />
              )}
            </div>
          </section>

          <div className="im-thread-panel">
            {!activeConversation && selectedId ? <BackToList english={english} onClick={() => openConversation(null)} label={backLabel} /> : null}
            {!activeConversation ? (
              threadError ? (
                <LoadFailure
                  inPanel
                  title={english ? 'Could not open this conversation' : 'تعذّر فتح هذه المحادثة'}
                  cause={apiErrorMessage(threadError, { lang })}
                  onRetry={() => void loadThread(selectedId)}
                  retrying={loadingThread}
                />
              ) : loadingList || listError || selectedId ? null : unreadConversations.length ? (
                <EmptyState
                  icon={MessageSquare}
                  title={countWords('unreadMessage', totalUnread, lang)}
                  description={english
                    ? <>The latest from <bdi>{unreadConversations[0].peer?.full_name}</bdi></>
                    : <>آخرها من <bdi>{unreadConversations[0].peer?.full_name}</bdi></>}
                  actionLabel={english ? 'Open it' : 'افتحها'}
                  onAction={() => openConversation(unreadConversations[0].id)}
                />
              ) : (
                <EmptyState icon={MessageSquare} title={english ? 'Select a conversation' : 'اختر محادثة لعرضها'} />
              )
            ) : (
              <>
                <TalkHead
                  english={english}
                  title={activeConversation.peer?.full_name
                    ? <bdi>{activeConversation.peer.full_name}</bdi>
                    : <bdi dir="ltr">{activeConversation.peer?.email}</bdi>}
                  meta={<span>{roleLabel(activeConversation.peer?.role, activeConversation.peer?.store_name, english)}</span>}
                  back={() => openConversation(null)}
                  backLabel={backLabel}
                />
                <Talk
                  english={english}
                  talk={selectedId}
                  thread={{
                    // While the next conversation loads, the one before it never stands under its name.
                    messages: messages.filter((message) => Number(message.conversation_id) === selectedId),
                    loading: loadingThread,
                    error: threadError,
                    retry: () => void loadThread(selectedId),
                  }}
                  isOwn={isOwn}
                  nameOf={(message) => message.sender?.full_name || ''}
                  onOpenPhoto={openLightbox}
                  failed={english ? 'Could not load the messages' : 'تعذّر تحميل الرسائل'}
                  none={english ? 'Send the first message in this private conversation.' : 'أرسل أول رسالة في هذه المحادثة الخاصة.'}
                />
                <ReplyComposer
                  talk={selectedId}
                  className="im-composer"
                  english={english}
                  body={body}
                  onBodyChange={setBody}
                  image={imageFile}
                  onPick={setImageFile}
                  accept="image/jpeg,image/png,image/webp"
                  sending={sending}
                  onSend={handleSend}
                  labels={{
                    addPhoto: english ? 'Attach image' : 'إرفاق صورة',
                    photoFile: english ? 'Image attachment file' : 'ملف الصورة المرفقة',
                    removePhoto: english ? 'Remove image' : 'إزالة الصورة',
                    replyPlaceholder: english ? 'Write a private message…' : 'اكتب رسالة خاصة…',
                    replyLabel: english ? 'Message text' : 'نص الرسالة',
                  }}
                />
              </>
            )}
          </div>
        </div>
      )}
      </div>

      {lightboxUrl ? (
        <div
          className="im-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={english ? 'Image preview' : 'معاينة الصورة'}
          onClick={closeLightbox}
        >
          <button
            ref={lightboxCloseBtnRef}
            type="button"
            className="im-lightbox-close"
            aria-label={english ? 'Close image preview' : 'إغلاق معاينة الصورة'}
            onClick={(e) => {
              e.stopPropagation();
              closeLightbox();
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
          <img
            src={lightboxUrl}
            alt={english ? 'Full attachment preview' : 'معاينة المرفق'}
            className="im-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}
    </section>
  );
}
