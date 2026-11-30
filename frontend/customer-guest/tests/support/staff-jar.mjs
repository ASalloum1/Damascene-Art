export function createStaffJar(base, fetcher = fetch) {
  const origin = new URL(base).origin;
  const cookies = new Map();

  async function send(path, init = {}) {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) throw new TypeError('A local API path is required.');
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new TypeError('Untrusted API origin.');
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Origin', origin);
    headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    if (!['GET', 'HEAD', 'OPTIONS'].includes((init.method || 'GET').toUpperCase())) {
      const token = cookies.get('XSRF-STAFF');
      if (!token) throw new Error('Staff CSRF cookie is unavailable.');
      headers.set('X-XSRF-TOKEN', decodeURIComponent(token));
    }
    const response = await fetcher(url, { ...init, headers, redirect: 'manual' });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';');
      const separator = pair.indexOf('=');
      if (separator > 0) {
        const name = pair.slice(0, separator);
        if (name === 'damascene_staff_session' || name === 'XSRF-STAFF') cookies.set(name, pair.slice(separator + 1));
      }
    }
    return response;
  }

  return {
    async login(email, password) {
      const bootstrap = await send('/sanctum/staff/csrf-cookie');
      if (!bootstrap.ok) throw new Error(`Staff CSRF bootstrap failed (${bootstrap.status}).`);
      const response = await send('/api/staff/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error(`Staff fixture login failed (${response.status}).`);
    },
    request: send,
  };
}
