// PROTOTYPE ONLY (#251). The support state and handlers of «تواصل معنا» for variants B
// and C, moved unchanged from ContactPage.jsx (variant A): identity guards, the
// authoritative catch-up after a resubscribe or a hidden tab, mark-read only while the
// thread is on screen, message dedupe, and the reopen on a customer reply. Additions:
// a draft linked-record choice by type, the 5 MB photo check before upload, and the
// prototype's forced states (?state=loading|empty|error).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import {
  fetchCustomerSupportConversation,
  fetchCustomerSupportConversations,
  fetchCustomerSupportLinkables,
  markCustomerSupportRead,
  sendCustomerSupportMessage,
  submitContactUsSupport,
} from '../../../api/customerSupportApi.js';
import { ensureCustomerEcho } from '../../../utils/customerEcho.js';
import { usePrototypeState } from '../../../prototype/prototypeParams.js';
import { CONTACT_COPY, t } from './contactCopy.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const NO_FIELD_ERRORS = { subject: '', message: '', image: '' };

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

const byLastMessage = (a, b) => {
  const ta = a.last_message_at ? Date.parse(a.last_message_at) : 0;
  const tb = b.last_message_at ? Date.parse(b.last_message_at) : 0;
  return tb - ta || b.id - a.id;
};

/** The image the customer picked, or an error message when it cannot be sent. */
export function checkImage(file, english) {
  if (!file) return { file: null, error: '' };
  if (!IMAGE_TYPES.includes(file.type)) return { file: null, error: t(CONTACT_COPY.imageType, english) };
  if (file.size > MAX_IMAGE_BYTES) return { file: null, error: t(CONTACT_COPY.imageTooLarge, english) };
  return { file, error: '' };
}

/** An object URL for a picked image, revoked when it changes. */
export function useImagePreview(file) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  return preview;
}

export function useCustomerSupport({ english }) {
  const { session } = useApi();
  const forcedState = usePrototypeState();
  const customerUser = session?.user ?? null;
  const isLoggedIn = Boolean(customerUser);
  const broadcastChannelKey = customerUser?.broadcast_channel_key ?? null;
  const echoReady = ensureCustomerEcho(
    customerUser?.id && broadcastChannelKey ? `customer:${customerUser.id}:${broadcastChannelKey}` : null,
  );

  const [viewMode, setViewMode] = useState('inbox'); // 'inbox' | 'new'
  const [draft, setDraft] = useState({ subject: '', message: '', description: '', linkType: '', linkId: '' });
  const [newImageFile, setNewImageFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState(NO_FIELD_ERRORS);

  const [linkables, setLinkables] = useState({ orders: [], return_requests: [], special_orders: [] });
  const [conversations, setConversations] = useState([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyImage, setReplyImage] = useState(null);
  const [replyError, setReplyError] = useState('');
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
      setConversations(data.conversations ?? []);
      setTotalUnread(Number(data.total_unread_count ?? 0));
      setError('');
    } catch (err) {
      if (!signal?.aborted && identityTokenRef.current === identityAtStart) {
        setError(err?.message || t(CONTACT_COPY.listError, english));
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
        setError(err?.message || t(CONTACT_COPY.threadError, english));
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
      if (document.visibilityState === 'visible') triggerAuthoritativeCatchUp();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isLoggedIn, triggerAuthoritativeCatchUp]);

  const handleRealtimeSupportMessage = useCallback((payload) => {
    const incoming = payload?.message;
    if (!incoming) return;
    const identityAtStart = identityTokenRef.current;
    const displayedNow = isCustomerThreadDisplayed(incoming.conversation_id);
    setMessages((prev) => dedupeMessages([...prev, incoming]));
    setConversations((prev) => prev
      .map((c) => (
        c.id === incoming.conversation_id
          ? { ...c, status: payload.status || c.status, last_message: incoming, last_message_at: incoming.created_at }
          : c
      ))
      .sort(byLastMessage));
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
      setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: '' } : prev));
    }
  }, []);

  const pickNewImage = useCallback((file) => {
    const checked = checkImage(file, english);
    setNewImageFile(checked.file);
    setFieldErrors((prev) => ({ ...prev, image: checked.error }));
  }, [english]);

  const pickReplyImage = useCallback((file) => {
    const checked = checkImage(file, english);
    setReplyImage(checked.file);
    setReplyError(checked.error);
  }, [english]);

  const startNew = useCallback(() => {
    setSuccess('');
    setError('');
    setViewMode('new');
  }, []);

  const openConversation = useCallback((conversationId) => {
    setSuccess('');
    setViewMode('inbox');
    setSelectedId(conversationId);
  }, []);

  const closeConversation = useCallback(() => setSelectedId(null), []);

  const showList = useCallback(() => {
    setSelectedId(null);
    setViewMode('inbox');
  }, []);

  const handleSubmitNew = async (event) => {
    event?.preventDefault?.();
    setError('');
    setSuccess('');
    const subject = draft.subject.trim();
    const message = draft.message.trim();
    const nextFieldErrors = {
      subject: subject ? '' : t(CONTACT_COPY.required, english),
      message: message ? '' : t(CONTACT_COPY.required, english),
      image: fieldErrors.image,
    };
    setFieldErrors(nextFieldErrors);
    if (!subject || !message) {
      setError(t(CONTACT_COPY.fillBoth, english));
      return false;
    }
    if (draft.linkType && !draft.linkId) {
      setError(t(CONTACT_COPY.pickRecord, english));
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
      setSuccess(t(CONTACT_COPY.sent, english));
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
      console.error('ContactPage.handleSubmitNew: submit failed', { status: err?.status, message: err?.message });
      setError(err?.message || t(CONTACT_COPY.sendFailed, english));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (event) => {
    event?.preventDefault?.();
    if (!selectedId || sendingReply) return;
    if (!replyBody.trim() && !replyImage) return;

    setSendingReply(true);
    setReplyError('');
    try {
      const data = await sendCustomerSupportMessage(selectedId, { body: replyBody, image: replyImage });
      if (data.message) setMessages((prev) => dedupeMessages([...prev, data.message]));
      if (data.conversation) {
        setConversations((prev) => {
          const next = prev.some((c) => c.id === data.conversation.id)
            ? prev.map((c) => (c.id === data.conversation.id ? data.conversation : c))
            : [data.conversation, ...prev];
          return next.sort(byLastMessage);
        });
      }
      setReplyBody('');
      setReplyImage(null);
    } catch (err) {
      setReplyError(err?.message || t(CONTACT_COPY.replyFailed, english));
    } finally {
      setSendingReply(false);
    }
  };

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  // PROTOTYPE ONLY: the owner can force the list's loading, empty or error state.
  const forced = isLoggedIn ? forcedState : null;
  const shownConversations = forced ? [] : conversations;

  return {
    isLoggedIn,
    customerUser,
    echoReady,
    broadcastChannelKey,
    realtime: {
      handleRealtimeSupportMessage,
      handleCustomerInboxUpdate,
      triggerAuthoritativeCatchUp,
    },
    viewMode: forced ? 'inbox' : viewMode,
    startNew,
    openConversation,
    closeConversation,
    showList,
    draft,
    updateDraft,
    newImageFile,
    pickNewImage,
    isSubmitting,
    handleSubmitNew,
    fieldErrors,
    error: forced === 'error' ? t(CONTACT_COPY.listError, english) : error,
    dismissError: () => setError(''),
    success: forced ? '' : success,
    dismissSuccess: () => setSuccess(''),
    linkables,
    conversations: shownConversations,
    totalUnread: forced ? 0 : totalUnread,
    selectedId: forced ? null : selectedId,
    activeConversation: forced ? null : activeConversation,
    messages,
    loadingList: forced === 'loading' || (loadingList && conversations.length === 0),
    listFailed: forced === 'error' || (Boolean(error) && conversations.length === 0 && !loadingList),
    retryList: () => {
      setError('');
      void loadConversations();
    },
    loadingThread,
    replyBody,
    setReplyBody,
    replyImage,
    pickReplyImage,
    replyError,
    sendingReply,
    handleSendReply,
  };
}
