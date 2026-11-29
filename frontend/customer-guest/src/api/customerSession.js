export function createCustomerClient({ baseUrl, origin, cookie, fetcher, identity = () => null }) {
  const appOrigin = new URL(origin).origin;
  const trustedBase = new URL(baseUrl || '/', appOrigin);
  if (trustedBase.origin !== appOrigin) throw new TypeError('Browser API requests must use the same origin.');
  let bootstrapPending;

  function endpoint(path) {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
      throw new TypeError('A local API path is required.');
    }
    const url = new URL(path, trustedBase);
    if (url.origin !== trustedBase.origin || !url.pathname.startsWith('/api/')) {
      throw new TypeError('The API path is not trusted.');
    }
    return url.toString();
  }

  function csrfToken() {
    const entry = cookie().split('; ').find((part) => part.startsWith('XSRF-CUSTOMER='));
    return entry ? decodeURIComponent(entry.slice('XSRF-CUSTOMER='.length)) : null;
  }

  function bootstrap() {
    if (!bootstrapPending) {
      bootstrapPending = fetcher(new URL('/sanctum/customers/csrf-cookie', trustedBase).toString(), {
        method: 'GET', credentials: 'include',
      }).then((response) => {
        if (!response.ok) throw new Error(`CSRF bootstrap failed (${response.status}).`);
      }).finally(() => { bootstrapPending = undefined; });
    }
    return bootstrapPending;
  }

  async function request(path, init = {}, { purpose = 'protected' } = {}) {
    const url = endpoint(path);
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      if (!csrfToken()) await bootstrap();
      const token = csrfToken();
      if (!token) throw new Error('CSRF cookie is unavailable.');
      headers.set('X-XSRF-TOKEN', token);
    }
    const initialIdentity = identity();
    const response = await fetcher(url, { ...init, method, headers, credentials: 'include' });
    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    const replayable = !init.body || typeof init.body === 'string' || init.body instanceof FormData || init.body instanceof URLSearchParams || init.body instanceof Blob;
    if (!unsafe || !replayable || response.status !== 419 || (await response.clone().json().catch(() => ({}))).code !== 'csrf_mismatch') return response;
    if (purpose !== 'guest' && !initialIdentity) return response;
    await bootstrap();
    if (purpose !== 'guest') {
      const current = identity();
      if (!current || current.id !== initialIdentity.id || current.generation !== initialIdentity.generation) return response;
      const me = await fetcher(endpoint('/api/customers/me'), { credentials: 'include', headers: { Accept: 'application/json' }, signal: init.signal });
      const user = me.ok ? (await me.json()).data?.user : null;
      const confirmed = identity();
      if (user?.id !== initialIdentity.id || !confirmed || confirmed.id !== initialIdentity.id || confirmed.generation !== initialIdentity.generation) return response;
    }
    const refreshed = csrfToken();
    if (!refreshed) return response;
    headers.set('X-XSRF-TOKEN', refreshed);
    return fetcher(url, { ...init, method, headers, credentials: 'include' });
  }

  function keepalive(path) {
    const url = endpoint(path);
    let token;
    try {
      token = csrfToken();
    } catch {
      return null;
    }
    if (!token) return null;
    const headers = new Headers({
      Accept: 'application/json',
      'ngrok-skip-browser-warning': 'true',
      'X-XSRF-TOKEN': token,
    });
    return fetcher(url, { method: 'POST', credentials: 'include', keepalive: true, headers });
  }

  return { request, bootstrap, keepalive };
}
