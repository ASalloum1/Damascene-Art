// «حسابي» data for the #250 variant B: the same requests and rules as
// AccountPage.jsx (variant A), returned as state and codes so each variant words
// them in Arabic or English.
import { useCallback, useEffect, useState } from 'react';
import { checkCustomerSession, clearCustomer, customerFetch, notifyCustomerChange, updateCustomer } from '../../../api/customerAuth.js';
import { useApi } from '../../../context/apiContext.js';
import { orderDate } from '../orders/useOrders.js';
import { fetchMyReviews } from '../../../api/reviewsApi.js';
import { pageLanguage, readJson } from '../../../utils/customerApi.js';
import { useToast } from '../../../components/toastContext.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';

const COUNT_REQUESTS = [
  { key: 'orders', path: '/api/customers/orders', pick: (d) => d?.data?.orders?.length ?? 0 },
  { key: 'wishlist', path: '/api/customers/wish-lists', pick: (d) => d?.data?.wish_lists?.length ?? 0 },
  { key: 'addresses', path: '/api/customers/addresses', pick: (d) => d?.data?.addresses?.length ?? 0 },
];

export const EMPTY_COUNTS = { orders: null, wishlist: null, reviews: null, addresses: null };
const EMPTY_PROFILE = { first_name: '', last_name: '', email: '', phone: '', address: '' };
const EMPTY_PASSWORD = { current_password: '', password: '', password_confirmation: '' };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_LENGTH = 255;
// ProfilePhotoService's rule until GET /profile hands over the server's own limits.
const PHOTO_LIMITS = { max_bytes: 5120 * 1024, types: ['image/jpeg', 'image/png', 'image/webp'] };
export const MIN_PASSWORD_LENGTH = 8;

function useOperationError() {
  const { showToast } = useToast();
  return (status) => {
    const lang = pageLanguage();
    showToast({ type: 'error', message: apiErrorMessage({ status }), lang, dismissLabel: lang === 'en' ? 'Close' : undefined });
  };
}

// Laravel's validation messages (ValidatesApiRequests) as codes the variants word.
const VALIDATION_CODES = [
  [/has already been taken/i, 'taken'],
  [/must be a valid email/i, 'email'],
  [/confirmation does not match/i, 'mismatch'],
  [/must be at least/i, 'tooShort'],
  [/must not be greater than/i, 'tooLong'],
  [/is required/i, 'required'],
];

function fieldCodesFrom(data) {
  const errors = data?.errors;
  if (!errors || typeof errors !== 'object') return {};
  return Object.fromEntries(Object.entries(errors).map(([field, messages]) => {
    const message = Array.isArray(messages) ? messages[0] ?? '' : String(messages);
    return [field, VALIDATION_CODES.find(([pattern]) => pattern.test(message))?.[1] ?? 'invalid'];
  }));
}

function profileToForm(profile) {
  return {
    first_name: profile?.first_name ?? '',
    last_name: profile?.last_name ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    address: profile?.address ?? '',
  };
}

// PortalController::updateProfile's rules, checked before sending.
function validateProfile(form) {
  const errors = {};
  if (!form.first_name.trim()) errors.first_name = 'required';
  if (!form.last_name.trim()) errors.last_name = 'required';
  if (!form.email.trim()) errors.email = 'required';
  else if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = 'email';
  ['first_name', 'last_name', 'email', 'phone'].forEach((field) => {
    if (!errors[field] && form[field].length > MAX_LENGTH) errors[field] = 'tooLong';
  });
  return errors;
}

// PortalController::updatePassword's rules.
function validatePassword(form) {
  const errors = {};
  if (!form.current_password) errors.current_password = 'currentRequired';
  if (form.password.length < MIN_PASSWORD_LENGTH) errors.password = 'tooShort';
  if (form.password_confirmation !== form.password) errors.password_confirmation = 'mismatch';
  return errors;
}

/** The four shortcut counts; each request fails alone and leaves its count null. */
export function useAccountCounts() {
  const { baseUrl, buildRequestInit } = useApi();
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const fetchCount = async ({ path, pick }) => {
      const response = await customerFetch(`${baseUrl}${path}`, buildRequestInit({ method: 'GET', signal: controller.signal }));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return pick(await response.json());
    };
    const requests = [
      ...COUNT_REQUESTS.map((request) => ({ key: request.key, run: () => fetchCount(request) })),
      {
        key: 'reviews',
        // The same reviews «تقييماتي» lists: product reviews and store ratings.
        run: async () => {
          const mine = await fetchMyReviews(baseUrl, buildRequestInit, controller.signal);
          return mine.product_reviews.length + mine.store_reviews.length;
        },
      },
    ];
    Promise.allSettled(requests.map((request) => request.run())).then((results) => {
      if (controller.signal.aborted) return;
      const next = { ...EMPTY_COUNTS };
      results.forEach((result, index) => {
        const { key } = requests[index];
        if (result.status === 'fulfilled' && typeof result.value === 'number') next[key] = result.value;
        else console.error(`useAccountCounts: ${key} count request failed`, result.reason);
      });
      setCounts(next);
      setSettled(true);
    });
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  return { counts, settled };
}

/** GET /api/customers/orders/latest, each order with the date it is shown under. */
export async function loadLatestOrders({ baseUrl, buildRequestInit }, signal) {
  const response = await customerFetch(`${baseUrl}/api/customers/orders/latest`, buildRequestInit({ method: 'GET', signal }));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await readJson(response);
  const orders = Array.isArray(data?.data?.orders) ? data.data.orders : [];
  return orders.map((order) => ({ ...order, date: orderDate(order) }));
}

/** GET /api/customers/orders/latest: { state: 'loading' | 'ready' | 'error', items }. */
export function useLatestOrders() {
  const { baseUrl, buildRequestInit } = useApi();
  const [latest, setLatest] = useState({ state: 'loading', items: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const items = await loadLatestOrders({ baseUrl, buildRequestInit }, controller.signal);
        setLatest({ state: 'ready', items });
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('useLatestOrders: latest orders request failed', err);
        setLatest({ state: 'error', items: [] });
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, attempt]);

  const retry = () => {
    setLatest({ state: 'loading', items: [] });
    setAttempt((previous) => previous + 1);
  };
  return { ...latest, retry };
}

export function useProfile() {
  const { baseUrl, buildRequestInit } = useApi();
  const showError = useOperationError();
  const [attempt, setAttempt] = useState(0);
  const [profile, setProfile] = useState(null);
  const [photoLimits, setPhotoLimits] = useState(PHOTO_LIMITS);
  const [load, setLoad] = useState('loading');
  const [form, setForm] = useState(EMPTY_PROFILE);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await customerFetch(`${baseUrl}/api/customers/profile`, buildRequestInit({ method: 'GET', signal: controller.signal }));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await readJson(response))?.data;
        const loaded = data?.profile ?? null;
        setProfile(loaded);
        if (data?.profile_photo_limits) setPhotoLimits(data.profile_photo_limits);
        setForm(profileToForm(loaded));
        setLoad('ready');
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('useProfile: profile request failed', err);
        setLoad('error');
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, attempt]);

  const retry = () => {
    setLoad('loading');
    setAttempt((previous) => previous + 1);
  };

  const setField = useCallback((field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  }, []);

  /** Puts the saved values back in the form (a variant's «إلغاء»). */
  const reset = useCallback(() => {
    setForm(profileToForm(profile));
    setErrors({});
    setStatus(null);
  }, [profile]);

  /** Resolves true when the profile saved. */
  const submit = async () => {
    setStatus(null);
    const found = validateProfile(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setStatus({ type: 'error', code: 'checkFields' });
      return false;
    }
    setSaving(true);
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/profile`, buildRequestInit({
        method: 'PUT',
        headers: { Accept: 'application/json' },
        body: JSON.stringify({
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: form.address.trim(),
        }),
      }));
      const data = await readJson(response);
      if (response.ok) {
        const saved = data?.data?.profile ?? null;
        setProfile(saved);
        setForm(profileToForm(saved));
        setStatus({ type: 'success', code: 'saved' });
        // Header B gets the customer's name from the session, including in other tabs.
        void checkCustomerSession();
        notifyCustomerChange();
        return true;
      }
      if (response.status === 422) {
        setErrors(fieldCodesFrom(data));
        setStatus({ type: 'error', code: 'checkFields' });
      } else {
        showError(response.status);
      }
    } catch {
      showError(0);
    } finally {
      setSaving(false);
    }
    return false;
  };

  /** A photo change touches only the photo, so an open edit form keeps its draft. */
  const setPhotoUrl = useCallback((url) => {
    setProfile((previous) => (previous ? { ...previous, profile_photo_url: url } : previous));
  }, []);

  return { profile, load, retry, form, errors, status, saving, setField, reset, submit, photoLimits, setPhotoUrl };
}

/**
 * POST and DELETE /api/customers/profile/photo. The file is checked against the server's limits
 * before it is sent; every refusal and failure is a Toast (ADR 0034).
 */
export function useProfilePhoto({ limits, copy, onChange }) {
  const { baseUrl, buildRequestInit } = useApi();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const notify = useCallback((type, message) => {
    const lang = pageLanguage();
    showToast({ type, message, lang, dismissLabel: lang === 'en' ? 'Close' : undefined });
  }, [showToast]);

  // Whole megabytes in digits 0-9 (ADR 0037); String() has no locale digits.
  const invalidText = useCallback(
    () => copy.invalid(String(Math.floor(limits.max_bytes / (1024 * 1024)))),
    [copy, limits.max_bytes],
  );

  const send = useCallback(async (init, doneKey) => {
    setBusy(true);
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/profile/photo`, init);
      const data = await readJson(response);
      if (!response.ok) {
        notify('error', apiErrorMessage({ status: response.status, body: data }, { byField: { photo: invalidText() } }));
        return;
      }
      const url = data?.data?.profile?.profile_photo_url ?? null;
      onChange(url);
      notify('success', copy[doneKey]);
      // The header shows the photo from the session. A session check (also what notifyCustomerChange
      // starts in this tab) hides the page while it runs and drops focus, so this tab updates its
      // copy; other tabs check theirs when they are shown again.
      updateCustomer({ profile_photo_url: url });
    } catch (err) {
      console.error('useProfilePhoto: photo request failed', err);
      notify('error', apiErrorMessage({ status: 0 }));
    } finally {
      setBusy(false);
    }
  }, [baseUrl, copy, invalidText, notify, onChange]);

  const upload = useCallback((file) => {
    if (!file || busy) return;
    if (!limits.types.includes(file.type) || file.size > limits.max_bytes) {
      notify('error', invalidText());
      return;
    }
    const body = new FormData();
    body.append('photo', file);
    void send(buildRequestInit({ method: 'POST', contentType: null, headers: { Accept: 'application/json' }, body }), 'uploaded');
  }, [busy, buildRequestInit, invalidText, limits, notify, send]);

  const remove = useCallback(() => {
    if (busy) return;
    void send(buildRequestInit({ method: 'DELETE', headers: { Accept: 'application/json' } }), 'removed');
  }, [busy, buildRequestInit, send]);

  return { busy, upload, remove, accept: limits.types.join(',') };
}

/** A password change signs the customer out everywhere. */
export function usePasswordChange() {
  const { baseUrl, buildRequestInit } = useApi();
  const showError = useOperationError();
  const [form, setForm] = useState(EMPTY_PASSWORD);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  const setField = useCallback((field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  }, []);

  const reset = useCallback(() => {
    setForm(EMPTY_PASSWORD);
    setErrors({});
    setStatus(null);
  }, []);

  const submit = async () => {
    setStatus(null);
    const found = validatePassword(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setStatus({ type: 'error', code: 'checkFields' });
      return;
    }
    setSaving(true);
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/profile/password`, buildRequestInit({
        method: 'PUT',
        headers: { Accept: 'application/json' },
        body: JSON.stringify(form),
      }));
      const data = await readJson(response);
      if (response.ok) {
        setForm(EMPTY_PASSWORD);
        setErrors({});
        setStatus({ type: 'success', code: 'changed' });
        clearCustomer();
        notifyCustomerChange();
      } else if (response.status === 422) {
        const fieldErrors = fieldCodesFrom(data);
        // A wrong current password comes back as a 422 with a message only.
        if (Object.keys(fieldErrors).length === 0 && /current password/i.test(data?.message ?? '')) {
          fieldErrors.current_password = 'currentWrong';
        }
        setErrors(fieldErrors);
        setStatus({ type: 'error', code: 'notChanged' });
      } else {
        showError(response.status);
      }
    } catch {
      showError(0);
    } finally {
      setSaving(false);
    }
  };

  return { form, errors, status, saving, setField, reset, submit };
}

/** Initials for the monogram: first letters of the first and last names. */
export function initialsOf(profile) {
  const letters = [profile?.first_name, profile?.last_name]
    .map((part) => String(part ?? '').trim().charAt(0))
    .filter(Boolean);
  // A zero-width non-joiner keeps two Arabic letters from joining into one shape.
  return letters.join('\u200c').toUpperCase();
}
