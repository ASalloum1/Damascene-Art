// A signed-in customer API client for staff tests that need customer-made data
// (ADR 0014): it carries the customer session cookie and its scoped CSRF token.
// It runs in the test process, so the browser keeps its staff session.
export async function signInCustomer(baseUrl: string, email: string, password: string) {
  const origin = new URL(baseUrl).origin;
  const cookies = new Map<string, string>();
  const send = async (apiPath: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Origin', origin);
    headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    // A FormData body sets its own multipart Content-Type with the boundary.
    if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const csrf = cookies.get('XSRF-CUSTOMER');
    if (csrf && (init.method ?? 'GET').toUpperCase() !== 'GET') headers.set('X-XSRF-TOKEN', decodeURIComponent(csrf));
    const response = await fetch(new URL(apiPath, origin), { ...init, headers, redirect: 'manual' });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';');
      const separator = pair.indexOf('=');
      if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  };

  const bootstrap = await send('/sanctum/customers/csrf-cookie');
  if (!bootstrap.ok) throw new Error(`Customer CSRF bootstrap failed (${bootstrap.status}).`);
  const login = await send('/api/customers/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  if (!login.ok) throw new Error(`Customer login failed (${login.status}): ${(await login.text()).slice(0, 300)}`);
  return send;
}
