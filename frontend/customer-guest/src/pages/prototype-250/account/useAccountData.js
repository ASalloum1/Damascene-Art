// «حسابي» data for the #250 variants B and C: the same requests and rules as
// AccountPage.jsx (variant A), returned as state and codes so each variant words
// them in Arabic or English.
import { useCallback, useEffect, useState } from 'react';
import { clearCustomer, customerFetch, notifyCustomerChange } from '../../../api/customerAuth.js';
import { useApi } from '../../../context/apiContext.js';
import { fetchMyReviews } from '../../../api/reviewsApi.js';
import { readJson } from '../../../utils/customerApi.js';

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
export const MIN_PASSWORD_LENGTH = 8;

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

/** GET /api/customers/orders/latest: { state: 'loading' | 'ready' | 'error', items }. */
export function useLatestOrders() {
  const { baseUrl, buildRequestInit } = useApi();
  const [latest, setLatest] = useState({ state: 'loading', items: [] });

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await customerFetch(`${baseUrl}/api/customers/orders/latest`, buildRequestInit({ method: 'GET', signal: controller.signal }));
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await readJson(response);
        setLatest({ state: 'ready', items: Array.isArray(data?.data?.orders) ? data.data.orders : [] });
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('useLatestOrders: latest orders request failed', err);
        setLatest({ state: 'error', items: [] });
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  return latest;
}

/**
 * The profile and its form. `status.code`: 'checkFields' | 'saved' | 'sessionExpired'
 * | 'saveFailed' (a 500, also a taken email today) | 'network'.
 */
export function useProfile() {
  const { baseUrl, buildRequestInit } = useApi();
  const [profile, setProfile] = useState(null);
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
        const loaded = (await readJson(response))?.data?.profile ?? null;
        setProfile(loaded);
        setForm(profileToForm(loaded));
        setLoad('ready');
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('useProfile: profile request failed', err);
        setLoad('error');
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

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
        return true;
      }
      if (response.status === 422) {
        setErrors(fieldCodesFrom(data));
        setStatus({ type: 'error', code: 'checkFields' });
      } else if (response.status === 401) {
        setStatus({ type: 'error', code: 'sessionExpired' });
      } else {
        // The backend also answers a taken email with a 500 today.
        console.error(`useProfile: profile update failed with HTTP ${response.status}`);
        setStatus({ type: 'error', code: 'saveFailed' });
      }
    } catch (err) {
      console.error('useProfile: profile update request failed', err);
      setStatus({ type: 'error', code: 'network' });
    } finally {
      setSaving(false);
    }
    return false;
  };

  return { profile, load, form, errors, status, saving, setField, reset, submit };
}

/**
 * The password form. `status.code`: 'checkFields' | 'changed' | 'notChanged'
 * | 'sessionExpired' | 'failed' | 'network'. A change signs the customer out
 * everywhere, as in variant A.
 */
export function usePasswordChange() {
  const { baseUrl, buildRequestInit } = useApi();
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
      } else if (response.status === 401) {
        setStatus({ type: 'error', code: 'sessionExpired' });
      } else {
        console.error(`usePasswordChange: password update failed with HTTP ${response.status}`);
        setStatus({ type: 'error', code: 'failed' });
      }
    } catch (err) {
      console.error('usePasswordChange: password update request failed', err);
      setStatus({ type: 'error', code: 'network' });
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
