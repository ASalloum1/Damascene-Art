// The signed-in customer's own review of one product: whether they may review it
// (they received an order containing it, ADR 0031), their review if any, the
// review rules the server sent, and the form that sends or edits it. The caller remounts it per product and customer.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../../context/apiContext.js';
import { fetchMyProductReview, submitProductReview } from '../../api/reviewsApi.js';
import { COPY } from './reviewCopy.js';

const EMPTY_DRAFT = { rating: 0, text: '' };

// The error line under the form for each failed send; others keep COPY.errorBody.
const SEND_ERRORS = {
  404: COPY.productGone,
  422: COPY.checkFields,
  429: COPY.tooManyTries,
};

export function useOwnProductReview(productId, signedIn, onSent) {
  const { baseUrl, buildRequestInit } = useApi();
  const [load, setLoad] = useState({ status: 'loading', eligible: false, mine: null, rules: null });
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState('idle');
  const [draft, setDraftState] = useState(EMPTY_DRAFT);
  const [fieldError, setFieldError] = useState('');
  const [errorCopy, setErrorCopy] = useState(null);
  // Set again on every mount: StrictMode unmounts and remounts once in development.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!signedIn || !productId) return undefined;
    const controller = new AbortController();
    fetchMyProductReview(baseUrl, buildRequestInit, productId, controller.signal)
      .then(({ eligible, review, rules }) => {
        setLoad({ status: 'ready', eligible, mine: review, rules });
        setPhase(review ? 'idle' : 'editing');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('useOwnProductReview: own review request failed', { productId, status: error?.status });
        setLoad({ status: 'error', eligible: false, mine: null, rules: null });
      });
    return () => controller.abort();
  }, [attempt, baseUrl, buildRequestInit, productId, signedIn]);

  const setDraft = useCallback((next) => {
    if (next.rating) setFieldError('');
    setDraftState(next);
  }, []);

  const startEdit = useCallback(() => {
    setFieldError('');
    setErrorCopy(null);
    setDraftState(load.mine ? { rating: load.mine.rating, text: load.mine.text ?? '' } : EMPTY_DRAFT);
    setPhase('editing');
  }, [load.mine]);

  const cancelEdit = useCallback(() => {
    setFieldError('');
    setErrorCopy(null);
    setDraftState(EMPTY_DRAFT);
    setPhase(load.mine ? 'idle' : 'editing');
  }, [load.mine]);

  const submit = useCallback(async () => {
    if (!draft.rating) {
      setFieldError('rating');
      return;
    }
    setFieldError('');
    setErrorCopy(null);
    setPhase('sending');
    try {
      const result = await submitProductReview(baseUrl, buildRequestInit, productId, {
        rating: draft.rating,
        text: draft.text.trim(),
      });
      if (!mounted.current) return;
      if (result.ok && result.review) {
        // 201 is a first review, 200 an edit; either way it waits for review again.
        setLoad((current) => ({ ...current, mine: result.review }));
        setDraftState(EMPTY_DRAFT);
        setPhase('sent');
        onSent?.();
        return;
      }
      if (result.status === 403) {
        setLoad((current) => ({ ...current, eligible: false }));
        setPhase('editing');
        return;
      }
      if (result.status === 422 && result.fieldErrors.includes('rating')) {
        setFieldError('rating');
        setPhase('editing');
        return;
      }
      // A 401 signs the customer out (customerFetch), and the section shows the sign-in prompt.
      if (!SEND_ERRORS[result.status] && result.status !== 401) {
        console.error('useOwnProductReview: review send failed', { productId, status: result.status });
      }
      setErrorCopy(SEND_ERRORS[result.status] ?? null);
      setPhase('error');
    } catch (error) {
      if (!mounted.current) return;
      console.error('useOwnProductReview: review send failed', { productId, error: error?.message });
      setErrorCopy(null);
      setPhase('error');
    }
  }, [baseUrl, buildRequestInit, draft, onSent, productId]);

  const retry = useCallback(() => {
    setLoad((current) => ({ ...current, status: 'loading' }));
    setAttempt((n) => n + 1);
  }, []);

  if (!signedIn) return { signedIn: false, status: 'ready', eligible: false, mine: null, rules: null };
  return {
    signedIn: true,
    status: load.status,
    eligible: load.eligible,
    mine: load.mine,
    rules: load.rules,
    phase,
    draft,
    fieldError,
    errorCopy,
    setDraft,
    startEdit,
    cancelEdit,
    submit,
    retry,
  };
}
