import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../../components/toastContext.js';
import {
  fetchCustomerSupportConversation,
  fetchCustomerSupportConversations,
  fetchCustomerSupportLinkables,
  markCustomerSupportRead,
  sendCustomerSupportMessage,
  submitContactUsSupport,
  supportErrorCopy,
} from '../../api/customerSupportApi.js';
import { ensureCustomerEcho } from '../../utils/customerEcho.js';
import { refusedField } from '../../utils/customerApi.js';
import { checkImage, loadProductPhoto } from './photo.js';
import { CONTACT_COPY, t } from './contactCopy.js';

const NO_FIELD_ERRORS = { subject: null, message: null, image: null };
// What to show when a failure is neither the server's answer nor the connection.
const REPLY_FAILED = { ar: 'تعذّر إرسال الرد.', en: 'Could not send the reply.' };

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

export function useCustomerSupport(customerUser, english, productId) {
  const isLoggedIn = Boolean(customerUser);
  const broadcastChannelKey = customerUser?.broadcast_channel_key ?? null;
  const echoReady = ensureCustomerEcho(
    customerUser?.id && broadcastChannelKey ? `customer:${customerUser.id}:${broadcastChannelKey}` : null,
  );

  // New Contact Us / Support form state
  const [viewMode, setViewMode] = useState(productId ? 'new' : 'inbox');
  const [draft, setDraft] = useState({ subject: '', message: '', description: '', linkType: '', linkId: '' });
  // undefined while fetching. A manual selection or removal always wins.
  const [newImageFile, setNewImageFile] = useState(isLoggedIn && productId ? undefined : null);
  const loadingPhoto = newImageFile === undefined;
  useEffect(() => {
    if (!loadingPhoto) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    void loadProductPhoto(productId, signal).then((file) => {
      if (!controller.signal.aborted) setNewImageFile((current) => current === undefined ? file : current);
    });
    return () => controller.abort();
  }, [loadingPhoto, productId]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // `error` holds only the form's own check; failed requests follow #243 round 2: a load
  // failure is a card with «إعادة المحاولة», a refused field sits under it, anything else is a Toast.
  // Each message is kept as its `{ ar, en }` copy, so it follows a language switch (#179).
  const [error, setError] = useState(null);
  const [listError, setListError] = useState(null);
  const [threadError, setThreadError] = useState(null);
  const [replyError, setReplyError] = useState(null);
  const [replyImageError, setReplyImageError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [fieldErrors, setFieldErrors] = useState(NO_FIELD_ERRORS);
  const { showToast } = useToast();

  // Support inbox state
  const [linkables, setLinkables] = useState({ orders: [], return_requests: [], special_orders: [] });
  const [linkError, setLinkError] = useState(null);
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
      setListError(null);
    } catch (err) {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) {
        setListError(supportErrorCopy(err, CONTACT_COPY.listError));
      }
    } finally {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) setLoadingList(false);
    }
  }, [isLoggedIn]);

  const loadThread = useCallback(async (conversationId, signal) => {
    if (!conversationId || !isLoggedIn) {
      setMessages([]);
      return;
    }
    const identityAtStart = identityTokenRef.current;
    const stale = () => signal?.aborted || identityTokenRef.current !== identityAtStart || selectedIdRef.current !== conversationId;
    setLoadingThread(true);
    setThreadError(null);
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
        setThreadError(supportErrorCopy(err, CONTACT_COPY.threadError));
      }
    } finally {
      if (!stale()) setLoadingThread(false);
    }
  }, [isLoggedIn, isCustomerThreadDisplayed]);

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
      setLinkError(null);
    } catch (err) {
      if (!signal?.aborted) setLinkError(supportErrorCopy(err));
    }
  }, []);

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

  const updateDraft = useCallback((field, value) => {
    setDraft((prev) => ({ ...prev, [field]: value, ...(field === 'linkType' ? { linkId: '' } : null) }));
    if (field === 'subject' || field === 'message') {
      setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: null } : prev));
    }
  }, []);

  const pickNewImage = useCallback((file) => {
    const checked = checkImage(file);
    setNewImageFile(checked.file);
    setFieldErrors((prev) => ({ ...prev, image: checked.error }));
  }, []);

  const handleSubmitNew = async (event) => {
    event?.preventDefault?.();
    if (isSubmitting || loadingPhoto) return false;
    setError(null);
    setSuccess(null);
    const subject = draft.subject.trim();
    const message = draft.message.trim();
    const nextFieldErrors = {
      subject: subject ? null : CONTACT_COPY.required,
      message: message ? null : CONTACT_COPY.required,
      image: fieldErrors.image,
    };
    setFieldErrors(nextFieldErrors);
    if (!subject || !message) {
      setError(CONTACT_COPY.fillBoth);
      return false;
    }
    if (draft.linkType && !draft.linkId) {
      setError(CONTACT_COPY.pickRecord);
      return false;
    }

    setIsSubmitting(true);
    try {
      const data = await submitContactUsSupport({
        subject: draft.subject,
        message: draft.message,
        description: draft.description,
        linkedType: draft.linkType || null,
        linkedId: draft.linkId ? Number(draft.linkId) : null,
        image: newImageFile,
      });
      setSuccess(CONTACT_COPY.sent);
      setDraft({ subject: '', message: '', description: '', linkType: '', linkId: '' });
      setNewImageFile(null);
      setFieldErrors(NO_FIELD_ERRORS);
      if (data.conversation) {
        setConversations((prev) => [data.conversation, ...prev.filter((c) => c.id !== data.conversation.id)]);
        setSelectedId(data.conversation.id);
        setViewMode('inbox');
      }
      return true;
    } catch (err) {
      console.error('ContactPage.handleSubmitNew: submit failed', { status: err?.status });
      const copy = supportErrorCopy(err, CONTACT_COPY.sendFailed);
      const field = refusedField(err, ['subject', 'message', 'image']);
      if (field) {
        setFieldErrors((prev) => ({ ...prev, [field]: copy }));
      } else {
        showToast({ message: t(copy, english), type: 'error', lang: english ? 'en' : 'ar', dismissLabel: english ? 'Close' : undefined });
      }
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (event) => {
    event.preventDefault();
    if (!selectedId || sendingReply || replyImageError) return;
    if (!replyBody.trim() && !replyImage) return;

    setSendingReply(true);
    setReplyError(null);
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
      const copy = supportErrorCopy(err, REPLY_FAILED);
      const field = refusedField(err, ['body', 'image']);
      if (field === 'image') {
        setReplyImageError(copy);
      } else if (field === 'body') {
        setReplyError(copy);
      } else {
        showToast({ message: t(copy, english), type: 'error', lang: english ? 'en' : 'ar', dismissLabel: english ? 'Close' : undefined });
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
      setReplyError(null);
      setReplyImageError(null);
      setMessages([]);
      setThreadError(null);
    }
    setSuccess(null);
    setError(null);
    setSelectedId(id);
    setViewMode(mode);
  }

  function pickReplyImage(input) {
    const { file, error } = checkImage(input);
    setReplyImage(file);
    setReplyImageError(error);
  }

  const say = (copy) => (copy ? t(copy, english) : '');

  return {
    isLoggedIn, echoReady, broadcastChannelKey, viewMode, selectedId, activeConversation,
    loadConversations, loadingList, listError: say(listError), conversations, totalUnread,
    loadThread, loadingThread, threadError: say(threadError), messages, success: say(success),
    startNew: () => selectConversation(null, 'new'),
    showList: () => selectConversation(null),
    openConversation: selectConversation,
    triggerAuthoritativeCatchUp, handleCustomerInboxUpdate, handleRealtimeSupportMessage,
    draft, updateDraft, linkables, linkError: say(linkError), loadLinkables,
    newImageFile, loadingPhoto, pickNewImage, isSubmitting, handleSubmitNew, error: say(error),
    fieldErrors: { subject: say(fieldErrors.subject), message: say(fieldErrors.message), image: say(fieldErrors.image) },
    replyBody, setReplyBody: (body) => { setReplyBody(body); setReplyError(null); },
    replyImage, pickReplyImage, sendingReply, handleSendReply,
    replyError: say(replyError), replyImageError: say(replyImageError),
  };
}
