import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../../components/toastContext.js';
import {
  fetchCustomerSupportConversation,
  fetchCustomerSupportConversations,
  fetchCustomerSupportLinkables,
  markCustomerSupportRead,
  sendCustomerSupportMessage,
  submitContactUsSupport,
} from '../../api/customerSupportApi.js';
import { ensureCustomerEcho } from '../../utils/customerEcho.js';
import { customerErrorMessage, refusedField } from '../../utils/customerApi.js';
import { checkImage } from './photo.js';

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

export function useCustomerSupport(customerUser, english) {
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  // `error` holds only the form's own check; failed requests follow #243 round 2: a load
  // failure is a card with «إعادة المحاولة», a refused field sits under it, anything else is a Toast.
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [threadError, setThreadError] = useState('');
  const [replyError, setReplyError] = useState('');
  const [replyImageError, setReplyImageError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ subject: '', message: '', image: '' });
  const { showToast } = useToast();

  // Support inbox state
  const [linkables, setLinkables] = useState({ orders: [], return_requests: [], special_orders: [] });
  const [linkError, setLinkError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyImage, setReplyImage] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);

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
    const stale = () => signal?.aborted || identityTokenRef.current !== identityAtStart || selectedIdRef.current !== conversationId;
    setLoadingThread(true);
    setThreadError('');
    try {
      const data = await fetchCustomerSupportConversation(conversationId, { signal });
      if (stale()) return;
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
        if (!stale()) {
          setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
          setTotalUnread(Number(readRes.total_unread_count ?? 0));
        }
      }
    } catch (err) {
      if (!stale()) {
        setThreadError(customerErrorMessage(err, { lang: english ? 'en' : 'ar', fallback: english ? 'Unable to load conversation.' : 'تعذّر تحميل المحادثة.' }));
      }
    } finally {
      if (!stale()) setLoadingThread(false);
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

  const loadLinkables = useCallback(async (signal) => {
    try {
      const data = await fetchCustomerSupportLinkables({ signal });
      if (signal?.aborted) return;
      setLinkables({
        orders: data.orders ?? [],
        return_requests: data.return_requests ?? [],
        special_orders: data.special_orders ?? [],
      });
      setLinkError('');
    } catch (err) {
      if (!signal?.aborted) setLinkError(customerErrorMessage(err, { lang: english ? 'en' : 'ar' }));
    }
  }, [english]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    const controller = new AbortController();
    void loadConversations(controller.signal);
    void loadLinkables(controller.signal);
    return () => controller.abort();
  }, [isLoggedIn, loadConversations, loadLinkables]);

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

  const handleRealtimeSupportMessage = useCallback((payload) => {
    const incoming = payload?.message;
    if (!incoming || incoming.conversation_id !== selectedIdRef.current) return;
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
    if (isSubmitting) return;
    setError('');
    setSuccess('');

    const nextFieldErrors = {
      subject: subject.trim() ? '' : (english ? 'This field is required.' : 'هذا الحقل مطلوب.'),
      message: message.trim() ? '' : (english ? 'This field is required.' : 'هذا الحقل مطلوب.'),
      image: fieldErrors.image,
    };
    setFieldErrors(nextFieldErrors);

    if (!subject.trim() || !message.trim()) {
      event.currentTarget.elements.namedItem(!subject.trim() ? 'subject' : 'message')?.focus();
      setError(english ? 'Please fill in the subject and message.' : 'يرجى تعبئة الموضوع والرسالة لإرسال طلب الدعم.');
      return;
    }
    if (fieldErrors.image) {
      event.currentTarget.querySelector('button[aria-describedby="contact-image-error"]')?.focus();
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
      setFieldErrors({ subject: '', message: '', image: '' });

      if (data.conversation) {
        setConversations((prev) => [data.conversation, ...prev.filter((c) => c.id !== data.conversation.id)]);
        setSelectedId(data.conversation.id);
        setViewMode('inbox');
      }
    } catch (err) {
      console.error('ContactPage.handleSubmitNew: submit failed', { status: err?.status });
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
    if (!selectedId || sendingReply || replyImageError) return;
    if (!replyBody.trim() && !replyImage) return;

    setSendingReply(true);
    setReplyError('');
    try {
      const data = await sendCustomerSupportMessage(selectedId, { body: replyBody, image: replyImage });
      if (selectedIdRef.current !== selectedId) return;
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
    } catch (err) {
      if (selectedIdRef.current !== selectedId) return;
      const text = customerErrorMessage(err, { lang: english ? 'en' : 'ar', fallback: english ? 'Failed to send reply.' : 'تعذّر إرسال الرد.' });
      const field = refusedField(err, ['body', 'image']);
      if (field === 'image') {
        setReplyImageError(text);
      } else if (field === 'body') {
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

  function selectConversation(id, mode = 'inbox') {
    catchUpThreadAbortRef.current?.abort();
    if (id !== selectedId) {
      setReplyBody('');
      setReplyImage(null);
      setReplyError('');
      setReplyImageError('');
      setMessages([]);
      setThreadError('');
    }
    setSuccess('');
    setSelectedId(id);
    setViewMode(mode);
  }

  function pickNewImage(input) {
    const { file, error } = checkImage(input, english);
    setNewImageFile(file);
    setFieldErrors((previous) => ({ ...previous, image: error }));
  }

  function pickReplyImage(input) {
    const { file, error } = checkImage(input, english);
    setReplyImage(file);
    setReplyImageError(error);
  }

  return {
    isLoggedIn, echoReady, broadcastChannelKey, viewMode, selectedId, activeConversation,
    loadConversations, loadingList, listError, conversations, totalUnread,
    loadThread, loadingThread, threadError, messages, success,
    startNew: () => selectConversation(null, 'new'),
    showList: () => selectConversation(null),
    openConversation: selectConversation,
    triggerAuthoritativeCatchUp, handleCustomerInboxUpdate, handleRealtimeSupportMessage,
    form: {
      subject, setSubject, description, setDescription, message, setMessage,
      linkedChoice, setLinkedChoice, linkables, linkError, loadLinkables,
      newImageFile, pickNewImage, fieldErrors, setFieldErrors, error, isSubmitting, handleSubmitNew,
    },
    reply: {
      replyBody, setReplyBody: (body) => { setReplyBody(body); setReplyError(''); },
      replyImage, pickReplyImage, replyError, imageError: replyImageError, sendingReply, onSubmit: handleSendReply,
    },
  };
}
