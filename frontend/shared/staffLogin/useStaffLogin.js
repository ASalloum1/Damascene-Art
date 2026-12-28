import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { staffSession } from '../browserStaffSession.mjs';
import { staffIdentityKey } from '../staffAuth.mjs';
import { staffHome } from '../staffNavigation.mjs';
import { notificationLocation } from '../staffRouter.mjs';
import { toastLocale } from '../toastLocale.mjs';
import { STAFF_LOGIN_COPY } from './staffLoginCopy.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseRetryAfter(response, body) {
  const header = response?.headers?.get?.('Retry-After');
  const raw = header ?? body?.retry_after;
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Whether the reader was on the way to a page of a panel, and not only to the panel's first page. */
function asksForPage() {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  return Boolean(/^\/(?:(?:admin|store)(?:\/|$))?([^/?#]*)/.exec(next)?.[1]);
}

/** Staff sign-in uses the staff-scoped session cookie and CSRF token (ADR 0014). */
export function useStaffLogin({ standaloneRole, notify, lang }) {
  const [email, setEmailState] = useState('');
  const [password, setPasswordState] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(null);
  const [refusals, setRefusals] = useState(0);
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });
  const [validationCount, setValidationCount] = useState(0);
  const [wrongPortal, setWrongPortal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [destinationUnavailable, setDestinationUnavailable] = useState('');

  const initialCheckDone = useRef(false);
  const identity = useSyncExternalStore(staffSession.subscribe, staffSession.snapshot);
  const identityKey = staffIdentityKey(identity.user);
  const userType = identity.user?.type ?? identity.user?.actor_type;

  const checking = identity.status === 'refreshing'
    || (identity.status === 'checking' && (!initialCheckDone.current || isRetrying));
  const unavailable = identity.status === 'unavailable';

  const setEmail = useCallback((value) => {
    setEmailState(value);
    setFieldErrors((current) => (current.email ? { ...current, email: '' } : current));
  }, []);

  const setPassword = useCallback((value) => {
    setPasswordState(value);
    setFieldErrors((current) => (current.password ? { ...current, password: '' } : current));
  }, []);

  const toggleShowPassword = useCallback(() => {
    setShowPassword((visible) => !visible);
  }, []);

  const goHome = useCallback(async (type, generation, expectedIdentityKey, signal) => {
    const role = type === 'admin' ? 'admin' : 'store';
    const ports = {
      admin: import.meta.env.VITE_STANDALONE_ADMIN_PORT,
      store: import.meta.env.VITE_STANDALONE_STORE_PORT,
    };
    if (standaloneRole && role !== standaloneRole && !ports[role]) {
      setDestinationUnavailable('unconfigured');
      return;
    }
    const portalPrefix = `/${role}`;
    const { origin, search } = window.location;
    const params = new URLSearchParams(search);
    const next = params.get('next');
    // Scope local dashboard paths to this role before staffHome checks the origin and prefix.
    if ((!standaloneRole || standaloneRole === role)
      && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*(?:[?#]|$)/.test(next)
      && !/^\/(admin|store|staff|api|sanctum)(?:[/?#]|$)/.test(next)) {
      params.set('next', portalPrefix + next);
    }
    const url = new URL(staffHome(type, { origin, search: params }, ports), origin);
    // Use the dashboard's record-link mapping and its actual mount point, including local /.
    const route = notificationLocation(url.href, {
      origin: url.origin,
      basePath: standaloneRole || ports[role] ? '/' : portalPrefix,
      portalPrefix,
      role: type,
    });
    url.pathname = route.pathname;
    url.search = route.search;
    if (url.origin !== window.location.origin) {
      try {
        await fetch(url.origin, {
          mode: 'no-cors',
          signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
        });
      } catch {
        if (!signal.aborted && staffSession.snapshot().generation === generation) {
          setDestinationUnavailable(url.toString());
        }
        return;
      }
    }
    const current = staffSession.snapshot();
    if (
      signal.aborted
      || current.status !== 'ready'
      || current.generation !== generation
      || staffIdentityKey(current.user) !== expectedIdentityKey
    ) {
      return;
    }
    window.location.replace(url.toString());
  }, [standaloneRole]);

  useEffect(() => {
    staffSession.check();
  }, []);

  useEffect(() => {
    if (identity.status === 'checking' || identity.status === 'refreshing') {
      return undefined;
    }
    initialCheckDone.current = true;
    if (!identityKey || !userType || identity.status !== 'ready') {
      setDestinationUnavailable('');
      return undefined;
    }

    setDestinationUnavailable('');
    const controller = new AbortController();
    goHome(userType, identity.generation, identityKey, controller.signal);
    return () => controller.abort();
  }, [identity.status, identity.generation, identityKey, userType, goHome]);

  // The wait counts down, and the form opens again by itself.
  useEffect(() => {
    if (!retryAfterSeconds) return undefined;
    const tick = setTimeout(() => {
      if (retryAfterSeconds === 1) setError('');
      setRetryAfterSeconds(retryAfterSeconds === 1 ? null : retryAfterSeconds - 1);
    }, 1000);
    return () => clearTimeout(tick);
  }, [retryAfterSeconds]);

  const notifyError = useCallback((key) => {
    notify({
      message: STAFF_LOGIN_COPY[lang].errors[key],
      type: 'error',
      lang,
      dismissLabel: toastLocale(lang).dismissLabel,
    });
  }, [lang, notify]);

  const reportValidation = useCallback((errors) => {
    setFieldErrors(errors);
    setValidationCount((count) => count + 1);
    notifyError('validation');
  }, [notifyError]);

  const submit = useCallback(async (event) => {
    event.preventDefault();
    setError('');
    setRetryAfterSeconds(null);
    setWrongPortal(false);

    const trimmedEmail = email.trim();
    const nextFieldErrors = {
      email: !trimmedEmail ? 'emailRequired' : (!EMAIL_RE.test(trimmedEmail) ? 'emailInvalid' : ''),
      password: !password ? 'passwordRequired' : '',
    };
    if (nextFieldErrors.email || nextFieldErrors.password) {
      reportValidation(nextFieldErrors);
      return;
    }

    setFieldErrors({ email: '', password: '' });
    setSubmitting(true);
    try {
      const response = await staffSession.login(trimmedEmail, password, remember);
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.data?.user) {
        return;
      }
      if (body.code === 'already_authenticated') {
        staffSession.check();
        return;
      }
      if (response.status === 422) {
        const serverErrors = body.errors || {};
        reportValidation({
          email: serverErrors.email ? 'emailInvalid' : '',
          password: serverErrors.password ? 'passwordRequired' : '',
        });
        return;
      }
      if (response.status === 429) {
        setRetryAfterSeconds(parseRetryAfter(response, body));
        setError('throttled');
        return;
      }
      if (body.code === 'wrong_portal') {
        setWrongPortal(true);
        setError('wrongPortal');
      } else if (body.code === 'account_disabled') {
        notifyError('disabled');
      } else if (response.status === 401) {
        notifyError('credentials');
        setRefusals((count) => count + 1);
      } else {
        setError('unavailable');
      }
    } catch {
      notifyError('network');
    } finally {
      setSubmitting(false);
    }
  }, [email, password, remember, reportValidation, notifyError]);

  const retrySessionCheck = useCallback(async () => {
    setIsRetrying(true);
    try {
      await staffSession.check();
    } finally {
      setIsRetrying(false);
    }
  }, []);

  const signedInName = `${identity.user?.first_name || ''} ${identity.user?.last_name || ''}`.trim();

  return {
    email,
    setEmail,
    password,
    setPassword,
    remember,
    setRemember,
    showPassword,
    toggleShowPassword,
    error,
    retryAfterSeconds,
    refusals,
    returns: asksForPage(),
    fieldErrors,
    validationCount,
    wrongPortal,
    submitting,
    checking,
    unavailable,
    isRetrying,
    destinationUnavailable,
    signedInName,
    signedInEmail: identity.user?.email,
    submit,
    retrySessionCheck,
  };
}
