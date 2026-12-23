import TruncatedValue from './TruncatedValue.jsx';
import StaffDialogClose from './StaffDialogClose.jsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import NoSearchMatch from './NoSearchMatch.jsx';
import dialogStyles from './supportInbox/SupportInboxLayout.module.css';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { countWords } from './countWords.mjs';
import look from './tabLook.module.css';
import { toLatinDigits } from './toLatinDigits.mjs';
import { shortDayTimeText } from './staffDateTime.mjs';
import { ReplyComposer } from './replyComposer/ReplyComposer.jsx';
import SupportInboxPanel from './SupportInboxPanel.jsx';
import { useReplyDrafts } from './useReplyDrafts.js';
import { useTabKeys } from './useTabKeys.js';
import './InternalMessagesWorkspace.css';

const messageTime = (isoString, english) => (isoString ? shortDayTimeText(isoString, english) : '');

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
  navNonce = 0,
  supportStartFor = null,
  onSupportStartForDone,
  useEcho,
  useConnectionStatus,
  icons,
  onTotalUnreadChange,
  onNavigate,
  onTabChange,
  onSectionChange,
  notify,
}) {
  const {
    ArrowLeft,
    ArrowRight,
    Lock,
    MessageSquare,
    Wifi,
    WifiOff,
    X,
  } = icons;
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
  const [selectedId, setSelectedId] = useState(() => (
    initialTab !== 'support' && initialConversationId ? Number(initialConversationId) : null
  ));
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

  const messagesEndRef = useRef(null);
  const lightboxTriggerRef = useRef(null);
  const lightboxCloseBtnRef = useRef(null);
  // null until the reporter's first status: the catch-up below only follows a later reconnect.
  const [connectionStatus, setConnectionStatus] = useState(null);

  const { listProps, tabProps } = useTabKeys({ active: activeTab, onSelect: onTabChange, panelId: () => 'messages-panel' });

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
    if (activeTab === 'internal' && initialConversationId) setSelectedId(Number(initialConversationId));
  }, [initialConversationId, activeTab, navNonce]);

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

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedId]);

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
      setSelectedId(conv.id);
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
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const name = conv.peer?.full_name?.toLowerCase() || '';
      const email = conv.peer?.email?.toLowerCase() || '';
      const preview = conv.last_message?.body?.toLowerCase() || '';
      return name.includes(q) || email.includes(q) || preview.includes(q);
    });
  }, [conversations, search]);

  const filteredContacts = useMemo(() => {
    if (!contacts) return [];
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) => (
      (c.full_name || '').toLowerCase().includes(q)
      || (c.email || '').toLowerCase().includes(q)
      || (c.store_name || '').toLowerCase().includes(q)
    ));
  }, [contacts, contactSearch]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const BackIcon = english ? ArrowLeft : ArrowRight;
  const lang = english ? 'en' : 'ar';

  return (
    <section
      className="im-shell"
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      data-im-theme={preferences.theme}
      aria-label={english ? 'Messages' : 'الرسائل'}
    >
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

      <header className="im-header">
        <div className="im-header-title-wrap">
          <div className="im-header-icon" aria-hidden="true">
            <MessageSquare size={26} />
          </div>
          <div>
            <h1 className="im-title">{english ? 'Messages' : 'الرسائل'}</h1>
            <p className="im-subtitle">
              {activeTab === 'support'
                ? (english
                  ? 'Registered customers\' support conversations. Claim one before replying so replies do not clash.'
                  : 'محادثات دعم العملاء المسجّلين. استلم المحادثة قبل الرد حتى لا تتضارب الردود.')
                : (english
                  ? 'Private manager-to-manager conversations with instant delivery and audit history.'
                  : 'محادثات داخلية خاصة بين المدراء بتسليم فوري وسجل ثابت للتدقيق.')}
            </p>
          </div>
        </div>

        <div className="im-header-controls">
          <span className="im-status-pill" data-connected={isConnected ? 'true' : 'false'} role="status">
            {isConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>
              {isConnected
                ? (english ? 'Live connected' : 'متصل لحظياً')
                : (english ? 'Connecting…' : 'جارٍ الاتصال…')}
            </span>
          </span>
        </div>
      </header>

      <div className="im-tabs" {...listProps} aria-label={english ? 'Message sections' : 'أقسام الرسائل'}>
        <button {...tabProps('internal')} id="messages-tab-internal" className={`im-tab-btn ${look.sectionTab}`}>
          <span>{english ? 'Internal conversations' : 'المحادثات الداخلية'}</span>
          {totalUnread > 0 ? (
            <span className={`im-tab-count ${look.count}`} aria-label={countWords('unreadMessage', totalUnread, lang)}>
              {totalUnread}
            </span>
          ) : null}
        </button>

        {showSupportTab ? (
          <button {...tabProps('support')} id="messages-tab-support" className={`im-tab-btn ${look.sectionTab}`}>
            <span>{english ? 'Customer support' : 'دعم العملاء'}</span>
            {supportUnread > 0 ? (
              <span className={`im-tab-count ${look.count}`} aria-label={countWords('unreadMessage', supportUnread, lang)}>
                {supportUnread}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      <div role="tabpanel" id="messages-panel" className="im-panel" aria-labelledby={`messages-tab-${activeTab}`}>
      {activeTab === 'support' ? (
        <SupportInboxPanel
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          broadcastChannelKey={broadcastChannelKey}
          english={english}
          notify={notify}
          initialConversationId={initialConversationId}
          navNonce={navNonce}
          startFor={supportStartFor}
          onStartForDone={onSupportStartForDone}
          useEcho={useEcho}
          onUnreadChange={handleSupportUnreadChange}
          onOpenLightbox={openLightbox}
        />
      ) : (
        <>
          <div className="im-subtabs" role="group" aria-label={english ? 'Internal message sections' : 'أقسام المحادثات الداخلية'}>
            <button
              type="button"
              className={`im-subtab-btn ${look.sectionTab}`}
              aria-pressed={internalSection === 'direct'}
              onClick={() => onSectionChange('direct')}
            >
              {english ? 'Direct conversations' : 'المحادثات المباشرة'}
            </button>
            <button
              type="button"
              className={`im-subtab-btn ${look.sectionTab}`}
              aria-pressed={internalSection === 'fulfillment'}
              onClick={() => onSectionChange('fulfillment')}
            >
              {english ? 'Fulfillment tasks' : 'رسائل مهام التجهيز'}
            </button>
          </div>

          {internalSection === 'fulfillment' ? (
            <FulfillmentMessagesPanel
              currentUserId={currentUserId}
              broadcastChannelKey={broadcastChannelKey}
              useEcho={useEcho}
              english={english}
              notify={notify}
              icons={icons}
              onNavigate={onNavigate}
            />
          ) : (
              <div
                className="im-layout im-inbox"
                data-mobile-view={selectedId ? 'thread' : 'list'}
                data-edited={replyEdited}
              >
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
                  className="im-search-input"
                  name="managerSearch"
                  autoComplete="off"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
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
                    <p className="im-conv-preview" role="status">{english ? 'Loading managers…' : 'جارٍ تحميل المدراء…'}</p>
                  ) : filteredContacts.length === 0 ? (
                    <p className="im-conv-preview" role="status">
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
                        <div>
                          <div className="im-conv-name"><bdi>{toLatinDigits(contact.full_name || contact.email || '')}</bdi></div>
                          <div className="im-conv-role">
                            {roleLabel(contact.role, toLatinDigits(contact.store_name || ''), english)}
                          </div>
                        </div>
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
              {filteredConversations.length > 0 ? (
                <div role="list">
                  {filteredConversations.map((conv) => {
                    const preview = conv.last_message?.body
                      || (conv.last_message?.attachments?.length
                        ? (english ? 'Image attachment' : 'صورة مرفقة')
                        : (english ? 'No messages yet' : 'لا توجد رسائل بعد'));

                    return (
                      <div key={conv.id} role="listitem">
                        <button
                          type="button"
                          className="im-conv-item"
                          data-active={selectedId === conv.id ? 'true' : 'false'}
                          onClick={() => setSelectedId(conv.id)}
                        >
                          <div className="im-conv-top">
                            <span className="im-conv-name">{conv.peer?.full_name ? <bdi>{conv.peer.full_name}</bdi> : <bdi dir="ltr">{conv.peer?.email || `#${conv.id}`}</bdi>}</span>
                            <span className="im-conv-time">{messageTime(conv.last_message_at, english)}</span>
                          </div>
                          <span className="im-conv-role">
                            {roleLabel(conv.peer?.role, conv.peer?.store_name, english)}
                          </span>
                          <div className="im-conv-preview-row">
                            <p className="im-conv-preview">{conv.last_message?.body ? <TruncatedValue>{preview}</TruncatedValue> : preview}</p>
                            {conv.unread_count > 0 ? (
                              <span className="im-badge centred-digits">{conv.unread_count}</span>
                            ) : null}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : listError ? null : loadingList ? (
                <div className="im-empty-box" role="status">
                  <p>{english ? 'Loading conversations…' : 'جارٍ تحميل المحادثات…'}</p>
                </div>
              ) : search.trim() ? (
                <NoSearchMatch>{english ? 'No conversations match your search' : 'لا توجد محادثات مطابقة للبحث'}</NoSearchMatch>
              ) : (
                <div className="im-empty-box">
                  <MessageSquare size={28} />
                  <h2 className="im-empty-title">
                    {english ? 'No internal conversations yet' : 'لا توجد محادثات داخلية بعد'}
                  </h2>
                  <p>
                    {english
                      ? 'Start a private conversation with another active manager.'
                      : 'ابدأ محادثة خاصة مع أي مدير نشط للتنسيق.'}
                  </p>
                </div>
              )}
            </div>
          </section>

          <div className="im-thread-panel">
            {!activeConversation ? (
              <>
                <div className="im-empty-header" aria-hidden="true" />
                <div className="im-empty-box">
                  <MessageSquare size={32} />
                  <h2 className="im-empty-title">
                    {english ? 'Select a conversation' : 'اختر محادثة لعرضها'}
                  </h2>
                  <p>
                    {english
                      ? 'Choose an existing thread or start a new private conversation with an active manager.'
                      : 'اختر محادثة قائمة أو ابدأ محادثة خاصة جديدة مع مدير نشط.'}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="im-thread-header">
                  <div className="im-thread-peer">
                    <button
                      type="button"
                      className="im-secondary-btn im-back-btn"
                      onClick={() => setSelectedId(null)}
                      aria-label={english ? 'Back to conversations' : 'العودة إلى المحادثات'}
                    >
                      <BackIcon size={16} />
                    </button>
                    <div className="im-thread-peer-meta">
                      <div className="im-conv-name">
                        {activeConversation.peer?.full_name
                          ? <bdi>{activeConversation.peer.full_name}</bdi>
                          : <bdi dir="ltr">{activeConversation.peer?.email}</bdi>}
                      </div>
                      <div className="im-conv-role">
                        {roleLabel(activeConversation.peer?.role, activeConversation.peer?.store_name, english)}
                      </div>
                    </div>
                  </div>
                  <span className="im-immutable-note">
                    <Lock size={13} />
                    <span>
                      {english ? 'Immutable private record' : 'سجل خاص ثابت'}
                    </span>
                  </span>
                </div>

                <div className="im-thread-body">
                  <div className="im-messages" aria-live="polite">
                    {threadError ? (
                      <LoadFailure
                        inPanel
                        compact
                        title={english ? 'Could not load the messages' : 'تعذّر تحميل الرسائل'}
                        cause={apiErrorMessage(threadError, { lang })}
                        onRetry={() => void loadThread(selectedId)}
                        retrying={loadingThread}
                      />
                    ) : null}
                    {loadingThread ? (
                      <div className="im-empty-box" role="status">
                        <p>{english ? 'Loading messages…' : 'جارٍ تحميل الرسائل…'}</p>
                      </div>
                    ) : messages.length === 0 ? (threadError ? null : (
                      <div className="im-empty-box">
                        <p>{english ? 'Send the first message in this private conversation.' : 'أرسل أول رسالة في هذه المحادثة الخاصة.'}</p>
                      </div>
                    )) : (
                      messages.map((msg) => {
                        const isOwn = Number(msg.sender_user_id) === Number(currentUserId);
                        return (
                          <div key={msg.id} className="im-msg-row" data-own={isOwn ? 'true' : 'false'}>
                            <div className="im-bubble">
                              {msg.body ? <p dir="auto" className="im-msg-text">{msg.body}</p> : null}
                              {(msg.attachments ?? []).map((att) => (
                                <button
                                  key={att.id}
                                  type="button"
                                  className="im-msg-image-btn"
                                  aria-label={english
                                    ? `Open image preview: ${att.original_name || 'Message attachment'}`
                                    : `فتح معاينة الصورة: ${att.original_name || 'مرفق صورة'}`}
                                  onClick={(e) => openLightbox(att.url, e.currentTarget)}
                                >
                                  <img
                                    src={att.url}
                                    alt={att.original_name || (english ? 'Message attachment' : 'مرفق صورة')}
                                    className="im-msg-image"
                                  />
                                </button>
                              ))}
                            </div>
                            <span className="im-msg-meta">
                              <bdi>{msg.sender?.full_name || ''}</bdi> · {messageTime(msg.created_at, english)}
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
                </div>
              </>
            )}
          </div>
        </div>
          )}
        </>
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
