// Hooks shared by the moderation variants: a minute clock for the deadlines, and the
// publish, hide-with-reason and public-reply actions against the planned API.

import { useCallback, useEffect, useState } from 'react';
import { moderationCopy, reviewKey } from './reviewModerationModel.js';

/** Re-renders every minute so deadlines stay current while the page is open. */
export function useNow(intervalMs = 60000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * Publish, hide-with-reason, and public-reply actions against the planned API,
 * with one busy key and per-review errors.
 */
export function useModerationActions({ api, english, notify, onUpdated }) {
  const copy = moderationCopy(english);
  const [busy, setBusy] = useState(null);
  const [errors, setErrors] = useState({});

  const run = useCallback(async (review, kind, call, success) => {
    const key = reviewKey(review);
    setBusy(`${key}:${kind}`);
    setErrors((prev) => ({ ...prev, [key]: '' }));
    try {
      const data = await call();
      if (data?.review) onUpdated(data.review);
      notify?.({ message: success, type: 'success' });
      return true;
    } catch (error) {
      console.error(`useModerationActions.${kind}: ${review.source} review ${review.id} failed`, error?.message);
      setErrors((prev) => ({ ...prev, [key]: copy.saveFailed }));
      notify?.({ message: copy.saveFailed, type: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  }, [copy, notify, onUpdated]);

  return {
    busy,
    errorFor: (review) => errors[reviewKey(review)] || '',
    isBusy: (review, kind) => busy === `${reviewKey(review)}:${kind}`,
    publish: (review) => run(review, 'publish', () => api.updateStatus(review.source, review.id, { status: 'published' }), copy.published),
    hide: (review, reason) => run(review, 'hide', () => api.updateStatus(review.source, review.id, { status: 'rejected', reason }), copy.hidden),
    saveReply: (review, text) => run(review, 'reply', () => api.savePublicReply(review.source, review.id, { text }), copy.replySaved),
    removeReply: (review) => run(review, 'removeReply', () => api.removePublicReply(review.source, review.id), copy.replyRemoved),
    startConversation: (review, message) => run(review, 'conversation', () => api.startConversation(review.source, review.id, message), copy.conversationStarted),
  };
}

