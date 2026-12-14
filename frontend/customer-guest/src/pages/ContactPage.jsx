import TruncatedValue from '../../../shared/TruncatedValue.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AR_LOCALE } from '../utils/locale.js';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  ImagePlus,
  Lock,
  Mail,
  Map,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Send,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import { useApi } from '../context/apiContext.js';
import { AuthPreferenceControls } from '../../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { useToast } from '../components/toastContext.js';
import {
  fetchCustomerSupportConversation,
  fetchCustomerSupportConversations,
  fetchCustomerSupportLinkables,
  markCustomerSupportRead,
  sendCustomerSupportMessage,
  submitContactUsSupport,
} from '../api/customerSupportApi.js';
import { ensureCustomerEcho } from '../utils/customerEcho.js';
import { customerErrorMessage, refusedField } from '../utils/customerApi.js';
import styles from './ContactPage.module.css';

function formatLatinTime(isoString, english) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(english ? 'en-US' : AR_LOCALE, {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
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

const LINKED_LABELS = {
  order: ['طلب', 'Order'],
  return_request: ['طلب إرجاع', 'Return'],
  special_order: ['طلب مخصص', 'Custom order'],
  product_review: ['تقييمك للمنتج', 'Your review of'],
};

function linkedLabel(record, english) {
  if (!record) return null;
  // A store rating has no reference the customer would recognise.
  if (record.type === 'store_rating') return english ? 'Your rating of our service' : 'تقييمك لخدمة المتجر';
  // A custom order and a wholesale request share `special_order`; `order_type` tells them apart.
  const labels = record.type === 'special_order' && record.order_type === 'wholesale'
    ? ['طلب جملة', 'Wholesale request']
    : LINKED_LABELS[record.type] ?? LINKED_LABELS.special_order;
  return `${labels[english ? 1 : 0]} ${record.reference}`;
}

function CustomerSupportSubscriber({ conversationId, broadcastChannelKey, onMessage, onResubscribed }) {
  const ref = useRef(onMessage);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    ref.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `support-conversations.${conversationId}.${broadcastChannelKey}`,
    '.support.message.sent',
    (payload) => {
      if (payload?.message) {
        ref.current(payload);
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

function CustomerSupportInboxSubscriber({ broadcastChannelKey, onInboxUpdate, onResubscribed }) {
  const ref = useRef(onInboxUpdate);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    ref.current = onInboxUpdate;
  }, [onInboxUpdate]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `customer-support-inbox.${broadcastChannelKey}`,
    '.customer.support.inbox.updated',
    (payload) => {
      ref.current(payload);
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

function CustomerConnectionBadge({ english, onReconnected }) {
  const status = useConnectionStatus();
  const prevStatusRef = useRef(status);
  const onReconnectedRef = useRef(onReconnected);

  useEffect(() => {
    onReconnectedRef.current = onReconnected;
  }, [onReconnected]);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (status === 'connected' && prev && prev !== 'connected') {
      onReconnectedRef.current?.();
    }
  }, [status]);

  const connected = status === 'connected';
  return (
    <span className={styles.statusPill} data-connected={connected ? 'true' : 'false'} role="status">
      {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
      <span>
        {connected
          ? (english ? 'Live connected' : 'متصل لحظياً')
          : (english ? 'Connecting...' : 'جارٍ الاتصال...')}
      </span>
    </span>
  );
}

export function ContactPage({ onNavigate }) {
  const { session } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const customerUser = session?.user ?? null;
  const isLoggedIn = Boolean(customerUser);
  const broadcastChannelKey = customerUser?.broadcast_channel_key ?? null;
  const echoReady = ensureCustomerEcho(
    customerUser?.id && broadcastChannelKey ? `customer:${customerUser.id}:${broadcastChannelKey}` : null,
  );

  // New Contact Us / Support form state
  const [viewMode, setViewMode] = useState('inbox'); // 'inbox' | 'new'
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [linkedChoice, setLinkedChoice] = useState('');
  const [newImageFile, setNewImageFile] = useState(null);
  const [newImagePreview, setNewImagePreview] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // `error` holds only the form's own check; failed requests follow #243 round 2: a load
  // failure is a card with «إعادة المحاولة», a refused field sits under it, anything else is a Toast.
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [threadError, setThreadError] = useState('');
  const [replyError, setReplyError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ subject: '', message: '', image: '' });
  const { showToast } = useToast();

  // Support inbox state
  const [linkables, setLinkables] = useState({ orders: [], return_requests: [], special_orders: [] });
  const [conversations, setConversations] = useState([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyImage, setReplyImage] = useState(null);
  const [replyImagePreview, setReplyImagePreview] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const newFileRef = useRef(null);
  const replyFileRef = useRef(null);
  const messagesEndRef = useRef(null);
  const viewModeRef = useRef(viewMode);
  const selectedIdRef = useRef(selectedId);
  const identityTokenRef = useRef(`${customerUser?.id || ''}:${broadcastChannelKey || ''}`);
  const catchUpListAbortRef = useRef(null);
  const catchUpThreadAbortRef = useRef(null);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    identityTokenRef.current = `${customerUser?.id || ''}:${broadcastChannelKey || ''}`;
    catchUpListAbortRef.current?.abort();
    catchUpThreadAbortRef.current?.abort();
  }, [customerUser?.id, broadcastChannelKey]);

  const isCustomerThreadDisplayed = useCallback((conversationId) => (
    viewModeRef.current === 'inbox'
    && Number(selectedIdRef.current) === Number(conversationId)
    && (typeof document === 'undefined' || document.visibilityState === 'visible')
  ), []);

  const loadConversations = useCallback(async (signal) => {
    if (!isLoggedIn) return;
    const identityAtStart = identityTokenRef.current;
    setLoadingList(true);
    try {
      const data = await fetchCustomerSupportConversations({ signal });
      if (signal?.aborted || identityTokenRef.current !== identityAtStart) return;
      const items = data.conversations ?? [];
      setConversations(items);
      setTotalUnread(Number(data.total_unread_count ?? 0));
      setListError('');
    } catch (err) {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) {
        setListError(customerErrorMessage(err, { lang: english ? 'en' : 'ar', fallback: english ? 'Unable to load support conversations.' : 'تعذّر تحميل محادثات الدعم.' }));
      }
    } finally {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) setLoadingList(false);
    }
  }, [isLoggedIn, english]);

  const loadThread = useCallback(async (conversationId, signal) => {
    if (!conversationId || !isLoggedIn) {
      setMessages([]);
      return;
    }
    const identityAtStart = identityTokenRef.current;
    setLoadingThread(true);
    setThreadError('');
    try {
      const data = await fetchCustomerSupportConversation(conversationId, { signal });
      if (signal?.aborted || identityTokenRef.current !== identityAtStart) return;
      const loaded = dedupeMessages(data.messages ?? []);
      setMessages(loaded);
      if (data.conversation) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === data.conversation.id);
          return exists
            ? prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
            : [data.conversation, ...prev];
        });
      }
      if ((data.conversation?.unread_count ?? 0) > 0 && loaded.length > 0 && isCustomerThreadDisplayed(conversationId)) {
        const lastId = loaded.at(-1)?.id ?? null;
        const readRes = await markCustomerSupportRead(conversationId, lastId);
        if (!signal?.aborted && identityTokenRef.current === identityAtStart) {
          setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
          setTotalUnread(Number(readRes.total_unread_count ?? 0));
        }
      }
    } catch (err) {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) {
        setThreadError(customerErrorMessage(err, { lang: english ? 'en' : 'ar', fallback: english ? 'Unable to load conversation.' : 'تعذّر تحميل المحادثة.' }));
      }
    } finally {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) setLoadingThread(false);
    }
  }, [isLoggedIn, english, isCustomerThreadDisplayed]);

  const triggerAuthoritativeCatchUp = useCallback(() => {
    if (!isLoggedIn) return;
    catchUpListAbortRef.current?.abort();
    const listController = new AbortController();
    catchUpListAbortRef.current = listController;
    void loadConversations(listController.signal);

    if (viewModeRef.current === 'inbox' && selectedIdRef.current) {
      catchUpThreadAbortRef.current?.abort();
      const threadController = new AbortController();
      catchUpThreadAbortRef.current = threadController;
      void loadThread(selectedIdRef.current, threadController.signal);
    }
  }, [isLoggedIn, loadConversations, loadThread]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    const controller = new AbortController();
    void loadConversations(controller.signal);
    fetchCustomerSupportLinkables({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setLinkables({
            orders: data.orders ?? [],
            return_requests: data.return_requests ?? [],
            special_orders: data.special_orders ?? [],
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isLoggedIn, loadConversations]);

  useEffect(() => {
    if (!selectedId || !isLoggedIn || viewMode !== 'inbox') {
      if (!selectedId) setMessages([]);
      return undefined;
    }
    const controller = new AbortController();
    void loadThread(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId, isLoggedIn, viewMode, loadThread]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerAuthoritativeCatchUp();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isLoggedIn, triggerAuthoritativeCatchUp]);

  useEffect(() => {
    if (!newImageFile) {
      setNewImagePreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(newImageFile);
    setNewImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [newImageFile]);

  useEffect(() => {
    if (!replyImage) {
      setReplyImagePreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(replyImage);
    setReplyImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [replyImage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedId]);

  const handleRealtimeSupportMessage = useCallback((payload) => {
    const incoming = payload?.message;
    if (!incoming) return;
    const identityAtStart = identityTokenRef.current;
    const displayedNow = isCustomerThreadDisplayed(incoming.conversation_id);
    setMessages((prev) => dedupeMessages([...prev, incoming]));
    setConversations((prev) => {
      const updated = prev.map((c) => (
        c.id === incoming.conversation_id
          ? {
            ...c,
            status: payload.status || c.status,
            last_message: incoming,
            last_message_at: incoming.created_at,
          }
          : c
      ));
      return updated.sort((a, b) => {
        const ta = a.last_message_at ? Date.parse(a.last_message_at) : 0;
        const tb = b.last_message_at ? Date.parse(b.last_message_at) : 0;
        return tb - ta || b.id - a.id;
      });
    });
    if (incoming.sender_role === 'support_team') {
      if (displayedNow) {
        markCustomerSupportRead(incoming.conversation_id, incoming.id)
          .then((res) => {
            if (identityTokenRef.current !== identityAtStart) return;
            setConversations((prev) => prev.map((c) => (
              c.id === incoming.conversation_id ? { ...c, unread_count: 0 } : c
            )));
            setTotalUnread(Number(res.total_unread_count ?? 0));
          })
          .catch(() => {});
      } else {
        void loadConversations();
      }
    }
  }, [isCustomerThreadDisplayed, loadConversations]);

  const handleCustomerInboxUpdate = useCallback((payload) => {
    void loadConversations();
    if (
      payload?.conversation_id
      && viewModeRef.current === 'inbox'
      && Number(payload.conversation_id) === Number(selectedIdRef.current)
    ) {
      void loadThread(Number(payload.conversation_id));
    }
  }, [loadConversations, loadThread]);

  const handleSubmitNew = async (event) => {
    event?.preventDefault?.();
    setError('');
    setSuccess('');

    const nextFieldErrors = {
      subject: subject.trim() ? '' : (english ? 'This field is required.' : 'هذا الحقل مطلوب.'),
      message: message.trim() ? '' : (english ? 'This field is required.' : 'هذا الحقل مطلوب.'),
      image: '',
    };
    setFieldErrors(nextFieldErrors);

    if (!subject.trim() || !message.trim()) {
      setError(english ? 'Please fill in the subject and message.' : 'يرجى تعبئة الموضوع والرسالة لإرسال طلب الدعم.');
      return;
    }

    let linkedType = null;
    let linkedId = null;
    if (linkedChoice) {
      const [type, rawId] = linkedChoice.split(':');
      if (type && rawId) {
        linkedType = type;
        linkedId = Number(rawId);
      }
    }

    setIsSubmitting(true);
    try {
      const data = await submitContactUsSupport({
        subject,
        message,
        description,
        linkedType,
        linkedId,
        image: newImageFile,
      });

      setSuccess(english
        ? 'Your support conversation was created. You can follow replies here.'
        : 'تم إرسال المراسلة وفتح محادثة الدعم بنجاح. يمكنك متابعة الردود هنا.');
      setDescription('');
      setSubject('');
      setMessage('');
      setLinkedChoice('');
      setNewImageFile(null);
      if (newFileRef.current) newFileRef.current.value = '';
      setFieldErrors({ subject: '', message: '', image: '' });

      if (data.conversation) {
        setConversations((prev) => [data.conversation, ...prev.filter((c) => c.id !== data.conversation.id)]);
        setSelectedId(data.conversation.id);
        setViewMode('inbox');
      }
    } catch (err) {
      console.error('ContactPage.handleSubmitNew: submit failed', { status: err?.status, serverMessage: err?.serverMessage });
      const text = customerErrorMessage(err, { lang: english ? 'en' : 'ar', fallback: english ? 'Failed to send your support request.' : 'فشل إرسال رسالتك. حاول مرة أخرى لاحقاً.' });
      const field = refusedField(err, ['subject', 'message', 'image']);
      if (field) {
        setFieldErrors((prev) => ({ ...prev, [field]: text }));
      } else {
        showToast({ message: text, type: 'error', lang: english ? 'en' : 'ar', dismissLabel: english ? 'Close' : undefined });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (event) => {
    event.preventDefault();
    if (!selectedId || sendingReply) return;
    if (!replyBody.trim() && !replyImage) return;

    setSendingReply(true);
    setReplyError('');
    try {
      const data = await sendCustomerSupportMessage(selectedId, { body: replyBody, image: replyImage });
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
      setReplyBody('');
      setReplyImage(null);
      if (replyFileRef.current) replyFileRef.current.value = '';
    } catch (err) {
      const text = customerErrorMessage(err, { lang: english ? 'en' : 'ar', fallback: english ? 'Failed to send reply.' : 'تعذّر إرسال الرد.' });
      if (refusedField(err, ['body', 'image'])) {
        setReplyError(text);
      } else {
        showToast({ message: text, type: 'error', lang: english ? 'en' : 'ar', dismissLabel: english ? 'Close' : undefined });
      }
    } finally {
      setSendingReply(false);
    }
  };

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const BackIcon = english ? ArrowLeft : ArrowRight;

  return (
    <div
      className={`${styles.container} auth-theme-surface`}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      data-support-theme={preferences.theme}
      data-auth-theme={preferences.theme}
    >
      {isLoggedIn && echoReady && broadcastChannelKey ? (
        <CustomerSupportInboxSubscriber
          broadcastChannelKey={broadcastChannelKey}
          onInboxUpdate={handleCustomerInboxUpdate}
          onResubscribed={triggerAuthoritativeCatchUp}
        />
      ) : null}

      {selectedId && echoReady && broadcastChannelKey ? (
        <CustomerSupportSubscriber
          conversationId={selectedId}
          broadcastChannelKey={broadcastChannelKey}
          onMessage={handleRealtimeSupportMessage}
          onResubscribed={triggerAuthoritativeCatchUp}
        />
      ) : null}

      <div className={styles.topBar}>
        <SectionHeader
          title={english ? 'Contact Us & Support' : 'تواصل معنا والدعم'}
          subtitle={english
            ? 'Send a support inquiry with optional photos and follow two-way replies from our Support Team.'
            : 'أرسل استفسارك مع إمكانية إرفاق صورة وتابع الردود ذهاباً وإياباً مع فريق الدعم.'}
        />
        <div className={styles.topControls}>
          {isLoggedIn && echoReady ? (
            <CustomerConnectionBadge english={english} onReconnected={triggerAuthoritativeCatchUp} />
          ) : null}
          <AuthPreferenceControls />
        </div>
      </div>

      {!isLoggedIn ? (
        <div className={styles.grid}>
          <div className={styles.formCard}>
            <h2 className={styles.cardHeading}>
              {english ? 'Sign in to contact Support' : 'سجّل الدخول للتواصل مع فريق الدعم'}
            </h2>
            <p className={styles.helperText}>
              {english
                ? 'Tracked support conversations are available for registered customers. Guests can use the storefront assistant anytime.'
                : 'محادثات الدعم المتتابعة متاحة للزبائن المسجّلين، بينما يبقى المساعد الآلي متاحاً للزوار في أي وقت.'}
            </p>
            <Button variant="primary" onClick={() => onNavigate?.('login')}>
              {english ? 'Sign in' : 'تسجيل الدخول'}
            </Button>
          </div>
          <ContactInfoColumn english={english} />
        </div>
      ) : (
        <div className={styles.supportWrapper}>
          <div className={styles.modeTabs} role="tablist" aria-label={english ? 'Support sections' : 'أقسام الدعم'}>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'inbox'}
              className={styles.modeTabBtn}
              onClick={() => setViewMode('inbox')}
            >
              <MessageSquare size={16} />
              <span>{english ? 'My support conversations' : 'محادثات الدعم'}</span>
              {totalUnread > 0 ? <span className={styles.unreadBadge}>{totalUnread}</span> : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'new'}
              className={styles.modeTabBtn}
              onClick={() => setViewMode('new')}
            >
              <Plus size={16} />
              <span>{english ? 'New support message' : 'مراسلة دعم جديدة'}</span>
            </button>
          </div>

          {error ? <div className={styles.errorMessage} role="alert">{error}</div> : null}
          {success ? <div className={styles.successMessage} role="status">{success}</div> : null}

          {viewMode === 'new' ? (
            <div className={styles.grid}>
              <form className={styles.formCard} onSubmit={handleSubmitNew}>
                <InputField
                  label={english ? 'Subject' : 'الموضوع'}
                  placeholder={english ? 'Message subject' : 'موضوع الرسالة'}
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    if (fieldErrors.subject) setFieldErrors((prev) => ({ ...prev, subject: '' }));
                  }}
                  required
                  error={fieldErrors.subject}
                />

                <label className={styles.fieldLabel}>
                  <span>{english ? 'Link to one of your records (optional)' : 'ربط بسجل يعود لك (اختياري)'}</span>
                  <select
                    className={styles.selectField}
                    value={linkedChoice}
                    onChange={(e) => setLinkedChoice(e.target.value)}
                  >
                    <option value="">{english ? 'General inquiry or complaint' : 'استفسار أو شكوى عامة'}</option>
                    {linkables.orders.length > 0 ? (
                      <optgroup label={english ? 'My Orders' : 'طلباتي'}>
                        {linkables.orders.map((o) => (
                          <option key={`order:${o.id}`} value={`order:${o.id}`}>
                            {english ? `Order ${o.reference}` : `طلب ${o.reference}`}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {linkables.return_requests.length > 0 ? (
                      <optgroup label={english ? 'My Return Requests' : 'طلبات الإرجاع'}>
                        {linkables.return_requests.map((r) => (
                          <option key={`return_request:${r.id}`} value={`return_request:${r.id}`}>
                            {english ? `Return ${r.reference}` : `إرجاع ${r.reference}`}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {linkables.special_orders.length > 0 ? (
                      <optgroup label={english ? 'My Custom and Wholesale Orders' : 'الطلبات المخصصة وطلبات الجملة'}>
                        {linkables.special_orders.map((s) => (
                          <option key={`special_order:${s.id}`} value={`special_order:${s.id}`}>
                            {linkedLabel(s, english)}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </select>
                </label>

                <InputField
                  label={english ? 'Short description (optional)' : 'وصف مختصر (اختياري)'}
                  placeholder={english ? 'Brief summary of your request' : 'وصف موجز لطلبك أو استفسارك'}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />

                <InputField
                  label={english ? 'Message' : 'الرسالة'}
                  textarea
                  placeholder={english ? 'Write your message here...' : 'اكتب رسالتك هنا...'}
                  rows={5}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (fieldErrors.message) setFieldErrors((prev) => ({ ...prev, message: '' }));
                  }}
                  required
                  error={fieldErrors.message}
                />

                <div className={styles.attachRow}>
                  <input
                    ref={newFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className={styles.hiddenFile}
                    aria-label={english ? 'Attach image to support request' : 'إرفاق صورة مع طلب الدعم'}
                    aria-invalid={Boolean(fieldErrors.image)}
                    aria-describedby={fieldErrors.image ? 'contact-image-error' : undefined}
                    onChange={(e) => {
                      setNewImageFile(e.target.files?.[0] ?? null);
                      setFieldErrors((prev) => (prev.image ? { ...prev, image: '' } : prev));
                    }}
                  />
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => newFileRef.current?.click()}
                  >
                    <ImagePlus size={16} />
                    <span>{english ? 'Attach image (optional)' : 'إرفاق صورة (اختياري)'}</span>
                  </button>
                  {newImagePreview ? (
                    <div className={styles.previewChip}>
                      <img src={newImagePreview} alt={newImageFile?.name || 'Preview'} className={styles.previewThumb} />
                      <span><bdi>{newImageFile?.name}</bdi></span>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={english ? 'Remove image' : 'إزالة الصورة'}
                        onClick={() => {
                          setNewImageFile(null);
                          if (newFileRef.current) newFileRef.current.value = '';
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : null}
                </div>
                {fieldErrors.image ? (
                  <p id="contact-image-error" className={styles.fieldError} role="alert">{fieldErrors.image}</p>
                ) : null}

                <Button variant="primary" full type="submit" disabled={isSubmitting}>
                  {isSubmitting
                    ? (english ? 'Sending...' : 'جاري الإرسال...')
                    : (english ? 'Send support message' : 'إرسال المراسلة')}
                </Button>
              </form>

              <ContactInfoColumn english={english} />
            </div>
          ) : (
            <div className={styles.inboxLayout} data-mobile-view={selectedId ? 'thread' : 'list'}>
              <aside className={styles.inboxSidebar} aria-label={english ? 'Support conversations list' : 'قائمة محادثات الدعم'}>
                <div className={styles.sidebarHead}>
                  <h2 className={styles.sidebarTitle}>
                    {english ? 'Your support threads' : 'محادثاتك مع الدعم'}
                  </h2>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => setViewMode('new')}
                  >
                    <Plus size={14} />
                    <span>{english ? 'New' : 'جديدة'}</span>
                  </button>
                </div>

                {/* A refresh that fails (realtime, tab focus) keeps the conversations already shown. */}
                {listError && !loadingList ? (
                  <LoadErrorCard
                    compact
                    title={english ? 'Unable to load support conversations' : 'تعذّر تحميل محادثات الدعم'}
                    description={listError}
                    retryLabel={english ? 'Try again' : 'إعادة المحاولة'}
                    onRetry={() => void loadConversations()}
                  />
                ) : null}
                <div className={styles.threadList} role="list">
                  {loadingList ? (
                    <div className={styles.emptyState} role="status">
                      <p>{english ? 'Loading conversations...' : 'جارٍ تحميل المحادثات...'}</p>
                    </div>
                  ) : listError && conversations.length === 0 ? null : conversations.length === 0 ? (
                    <div className={styles.emptyState}>
                      <MessageSquare size={28} />
                      <p>{english ? 'No support conversations yet.' : 'لا توجد محادثات دعم بعد.'}</p>
                      <Button variant="primary" onClick={() => setViewMode('new')}>
                        {english ? 'Start a support conversation' : 'ابدأ محادثة دعم'}
                      </Button>
                    </div>
                  ) : (
                    conversations.map((conv) => {
                      const preview = conv.last_message?.body
                        || (conv.last_message?.attachments?.length
                          ? (english ? 'Image attachment' : 'صورة مرفقة')
                          : '');
                      const linkText = linkedLabel(conv.linked_record, english);

                      return (
                        <div key={conv.id} role="listitem">
                          <button
                            type="button"
                            className={styles.threadItem}
                            data-active={selectedId === conv.id ? 'true' : 'false'}
                            onClick={() => setSelectedId(conv.id)}
                          >
                            <div className={styles.threadTop}>
                              <span className={styles.threadSubject}><bdi>{conv.subject}</bdi></span>
                              <span className={styles.threadTime}>{formatLatinTime(conv.last_message_at, english)}</span>
                            </div>
                            <div className={styles.pillRow}>
                              <span className={styles.pill} data-tone={conv.status === 'closed' ? 'closed' : 'open'}>
                                {conv.status === 'closed'
                                  ? (english ? 'Closed' : 'مغلقة')
                                  : (english ? 'Open' : 'مفتوحة')}
                              </span>
                              {linkText ? <span className={styles.pill} data-tone="link">{linkText}</span> : null}
                            </div>
                            <div className={styles.threadBottom}>
                              <p className={styles.threadPreview}>{conv.last_message?.body ? <TruncatedValue>{preview}</TruncatedValue> : preview}</p>
                              {conv.unread_count > 0 ? <span className={styles.unreadBadge}>{conv.unread_count}</span> : null}
                            </div>
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>

              <div className={styles.threadPanel}>
                {!activeConversation ? (
                  <div className={styles.emptyState}>
                    <MessageSquare size={32} />
                    <h3>{english ? 'Select a support conversation' : 'اختر محادثة لعرضها'}</h3>
                    <p>
                      {english
                        ? 'Choose a thread to read replies from Support Team or start a new one.'
                        : 'اختر محادثة لقراءة ردود فريق الدعم أو ابدأ مراسلة جديدة.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className={styles.threadHeader}>
                      <div className={styles.threadHeaderLeft}>
                        <button
                          type="button"
                          className={`${styles.secondaryBtn} ${styles.backBtn}`}
                          onClick={() => setSelectedId(null)}
                          aria-label={english ? 'Back to list' : 'العودة إلى القائمة'}
                        >
                          <BackIcon size={16} />
                        </button>
                        <div>
                          <div className={styles.threadSubject}><bdi>{activeConversation.subject}</bdi></div>
                          <div className={styles.pillRow}>
                            <span className={styles.pill} data-tone={activeConversation.status === 'closed' ? 'closed' : 'open'}>
                              {activeConversation.status === 'closed'
                                ? (english ? 'Closed' : 'مغلقة')
                                : (english ? 'Open' : 'مفتوحة')}
                            </span>
                            {activeConversation.linked_record ? (
                              <span className={styles.pill} data-tone="link">
                                {linkedLabel(activeConversation.linked_record, english)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <span className={styles.immutableNote}>
                        <Lock size={12} />
                        <span>{english ? 'Support Team' : 'فريق الدعم'}</span>
                      </span>
                    </div>

                    <div className={styles.messagesList} aria-live="polite">
                      {loadingThread ? (
                        <div className={styles.emptyState} role="status">
                          <p>{english ? 'Loading messages...' : 'جارٍ تحميل الرسائل...'}</p>
                        </div>
                      ) : (
                        <>
                          {/* A refresh that fails keeps the messages already shown. */}
                          {threadError ? (
                            <LoadErrorCard
                              compact
                              title={english ? 'Unable to load the conversation' : 'تعذّر تحميل المحادثة'}
                              description={threadError}
                              retryLabel={english ? 'Try again' : 'إعادة المحاولة'}
                              onRetry={() => void loadThread(selectedId)}
                            />
                          ) : null}
                          {messages.map((msg) => {
                          const isOwn = msg.sender_role === 'customer';
                          const senderLabel = isOwn
                            ? (english ? 'You' : 'أنت')
                            : (english ? 'Support Team' : 'فريق الدعم');
                          return (
                            <div key={msg.id} className={styles.msgRow} data-own={isOwn ? 'true' : 'false'}>
                              <div className={styles.msgBubble}>
                                {msg.body ? <p dir="auto" className={styles.msgText}>{msg.body}</p> : null}
                                {(msg.attachments ?? []).map((att) => (
                                  <img
                                    key={att.id}
                                    src={att.url}
                                    alt={att.original_name || (english ? 'Attachment' : 'مرفق صورة')}
                                    className={styles.msgImage}
                                    onClick={() => setLightboxUrl(att.url)}
                                  />
                                ))}
                              </div>
                              <span className={styles.msgMeta}>
                                {senderLabel} · {formatLatinTime(msg.created_at, english)}
                              </span>
                            </div>
                          );
                        })}
                        </>
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {activeConversation.status === 'closed' ? (
                      <div className={styles.reopenNote} role="status">
                        {english
                          ? 'This conversation is closed. Sending a new reply will automatically reopen it.'
                          : 'هذه المحادثة مغلقة، وسيؤدي إرسال رد جديد إلى إعادة فتحها تلقائياً.'}
                      </div>
                    ) : null}

                    <form className={styles.composer} onSubmit={handleSendReply}>
                      {replyImagePreview ? (
                        <div className={styles.previewChip}>
                          <img src={replyImagePreview} alt={replyImage?.name || 'Preview'} className={styles.previewThumb} />
                          <span><bdi>{replyImage?.name}</bdi></span>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            aria-label={english ? 'Remove image' : 'إزالة الصورة'}
                            onClick={() => {
                              setReplyImage(null);
                              if (replyFileRef.current) replyFileRef.current.value = '';
                            }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : null}
                      <div className={styles.composerRow}>
                        <input
                          ref={replyFileRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className={styles.hiddenFile}
                          aria-label={english ? 'Reply attachment file' : 'ملف صورة الرد'}
                          onChange={(e) => {
                            setReplyImage(e.target.files?.[0] ?? null);
                            setReplyError('');
                          }}
                        />
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={() => replyFileRef.current?.click()}
                          aria-label={english ? 'Attach image' : 'إرفاق صورة'}
                        >
                          <ImagePlus size={18} />
                        </button>
                        <textarea
                          dir="auto"
                          className={styles.composerInput}
                          rows={2}
                          value={replyBody}
                          onChange={(e) => {
                            setReplyBody(e.target.value);
                            if (replyError) setReplyError('');
                          }}
                          placeholder={english ? 'Write a reply to Support Team...' : 'اكتب ردّك إلى فريق الدعم...'}
                          aria-label={english ? 'Support reply message' : 'نص الرد على الدعم'}
                          aria-invalid={Boolean(replyError)}
                          aria-describedby={replyError ? 'contact-reply-error' : undefined}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendReply(e);
                            }
                          }}
                        />
                        <button
                          type="submit"
                          className={styles.sendBtn}
                          disabled={sendingReply || (!replyBody.trim() && !replyImage)}
                        >
                          <Send size={16} />
                          <span>{english ? 'Send' : 'إرسال'}</span>
                        </button>
                      </div>
                      {replyError ? (
                        <p id="contact-reply-error" className={styles.fieldError} role="alert">{replyError}</p>
                      ) : null}
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {lightboxUrl ? (
        <div
          className={styles.lightbox}
          role="dialog"
          aria-modal="true"
          aria-label={english ? 'Image preview' : 'معاينة الصورة'}
          onClick={() => setLightboxUrl(null)}
        >
          <img src={lightboxUrl} alt={english ? 'Full image preview' : 'معاينة المرفق'} className={styles.lightboxImg} />
        </div>
      ) : null}
    </div>
  );
}

function ContactInfoColumn({ english }) {
  return (
    <div className={styles.infoCol}>
      <div className={styles.infoCard}>
        <h3 className={styles.infoHeading}>{english ? 'Contact information' : 'معلومات التواصل'}</h3>
        <div className={styles.contactRow}>
          <Mail size={18} className={styles.contactIcon} />
          <span>info@damascene-art.com</span>
        </div>
        <div className={styles.contactRow}>
          <Phone size={18} className={styles.contactIcon} />
          <span><bdi dir="ltr">+963 11 000 0000</bdi></span>
        </div>
        <div className={styles.contactRow}>
          <Smartphone size={18} className={styles.contactIcon} />
          <span>{english ? 'WhatsApp: ' : 'واتساب: '}<bdi dir="ltr">+963 900 000 000</bdi></span>
        </div>
        <div className={styles.contactRow}>
          <MapPin size={18} className={styles.contactIcon} />
          <span>{english ? 'Damascus, Al-Hamidiyah Souq' : 'دمشق، سوق الحميدية'}</span>
        </div>
        <div className={styles.contactRow}>
          <Clock size={18} className={styles.contactIcon} />
          <span>{english ? 'Sat - Thu: 9 AM - 6 PM' : 'السبت - الخميس: 9 ص - 6 م'}</span>
        </div>
      </div>

      <div className={styles.mapCard}>
        <Map size={28} className={styles.mapIcon} />
        <span>{english ? 'Location: Al-Hamidiyah Souq, Damascus' : 'الموقع: سوق الحميدية، دمشق'}</span>
      </div>
    </div>
  );
}

export default ContactPage;
