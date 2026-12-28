// The cookie session of the signed-in customer (decisions/0014), as the current app keeps it: every request stays on
// this origin, a write carries the CSRF cookie's token, and all open tabs hear when the customer changes.

export type Customer = {
  id: number; first_name: string; last_name: string; email?: string; phone?: string | null;
  profile_photo_url?: string | null; google_picture_waiting?: boolean;
  /** False for an account that came with Google and has no password of its own yet. */
  has_password?: boolean;
  /** Names the private channel that this customer's messages arrive on. */
  broadcast_channel_key?: string;
};
/** `generation` moves on whenever another answer about who is signed in arrives, so an older request can tell that it is late. */
export type Session = {
  user: Customer | null; status: 'checking' | 'ready' | 'unavailable'; generation: number;
  /** Somebody was signed in here, and the server says that this is over: not after signing out on this page. */
  ended: boolean;
};
/** `guest` may be sent by anybody; `session` asks who is signed in; every other request belongs to the signed-in customer. */
type Purpose = 'guest' | 'session' | 'protected';

const CHANNEL = 'damascene-customer-session';
const CHANNEL_KEY = 'damascene-customer-session-event';
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

let session: Session = { user: null, status: 'checking', generation: 0, ended: false };
const listeners = new Set<() => void>();

function publish(user: Customer | null, status: Session['status'], next = false, ended = session.ended) {
  session = { user, status, generation: session.generation + (next ? 1 : 0), ended: !user && ended };
  listeners.forEach((listener) => listener());
}

export const customerSession = () => session;
export const onCustomerSession = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const confirmCustomer = (user: Customer) => publish(user, 'ready', true);
/** Changes fields of the signed-in customer this tab shows, without a session check. */
export const updateCustomer = (fields: Partial<Customer>) => { if (session.user) publish({ ...session.user, ...fields }, session.status); };
export const clearCustomer = () => publish(null, 'ready', true, false);
const endSession = () => publish(null, 'ready', true, session.ended || session.user !== null);

/** Also runs on expiry, password reset and an account change in another tab. */
export function onCustomerDeparture(clear: () => void) {
  let owner = session.user?.id;
  return onCustomerSession(() => {
    const previous = owner;
    owner = session.user?.id;
    if (previous !== undefined && owner !== previous) clear();
  });
}

/** Tells the other tabs of this browser to ask again who is signed in. */
export function notifyCustomerChange() {
  const event = { scope: 'customer', id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}` };
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(event);
    channel.close();
  } else {
    try { localStorage.setItem(CHANNEL_KEY, JSON.stringify(event)); } catch { /* the other tabs ask again when they are opened */ }
  }
}

/** Asks again when this tab is opened again, or when another tab says that the customer changed. */
export function watchCustomerSession() {
  void checkCustomerSession();
  const again = () => { if (document.visibilityState === 'visible') void checkCustomerSession(); };
  // A check started before the other tab's change can still answer with the previous customer.
  const changed = () => { void checkCustomerSession(true); };
  const stored = (event: StorageEvent) => { if (event.key === CHANNEL_KEY) changed(); };
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
  if (channel) channel.onmessage = changed;
  window.addEventListener('focus', again);
  window.addEventListener('pageshow', again);
  window.addEventListener('storage', stored);
  document.addEventListener('visibilitychange', again);
  return () => {
    channel?.close();
    window.removeEventListener('focus', again);
    window.removeEventListener('pageshow', again);
    window.removeEventListener('storage', stored);
    document.removeEventListener('visibilitychange', again);
  };
}

const csrfToken = () => {
  const entry = document.cookie.split('; ').find((part) => part.startsWith('XSRF-CUSTOMER='));
  try { return entry ? decodeURIComponent(entry.slice('XSRF-CUSTOMER='.length)) : null; } catch { return null; } // a broken cookie is like none: a new one is asked for
};

let bootstrap: Promise<void> | undefined;
/** Asks for the CSRF cookie. Requests that need it at the same time share one answer. */
export function primeCsrf() {
  bootstrap ??= fetch('/sanctum/customers/csrf-cookie', { credentials: 'include' })
    .then((response) => { if (!response.ok) throw new Error(`CSRF bootstrap failed (${response.status}).`); })
    .finally(() => { bootstrap = undefined; });
  return bootstrap;
}

/** Only an address of this server's API. A link or an answer can never send the customer's request somewhere else. */
function endpoint(path: string) {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) throw new TypeError('A local API path is required.');
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) throw new TypeError('The API path is not trusted.');
  return url.toString();
}

const canSendAgain = (body: BodyInit | null | undefined) => !body || typeof body === 'string' || body instanceof FormData || body instanceof URLSearchParams || body instanceof Blob;

/** A focus check may confirm the same customer again while a write is in flight. */
export function requireSameCustomer(before: Session) {
  if (before.user && before.user.id !== session.user?.id) throw new DOMException('Customer changed', 'AbortError');
}

async function request(path: string, init: RequestInit, purpose: Purpose) {
  const url = endpoint(path), method = (init.method ?? 'GET').toUpperCase(), writes = !SAFE.has(method);
  const headers = new Headers(init.headers);
  headers.delete('Authorization');
  headers.set('Accept', 'application/json');
  const before = session;
  if (writes) {
    if (!csrfToken()) {
      await primeCsrf();
      if (purpose === 'protected') requireSameCustomer(before);
    }
    const token = csrfToken();
    if (!token) throw new Error('CSRF cookie is unavailable.');
    headers.set('X-XSRF-TOKEN', token);
  }
  const send = () => fetch(url, { ...init, method, headers, credentials: 'include' });
  const response = await send();
  if (!writes || !canSendAgain(init.body) || response.status !== 419 || (await response.clone().json().catch(() => ({}))).code !== 'csrf_mismatch') return response;
  if (purpose !== 'guest' && !before.user) return response;
  await primeCsrf();
  if (purpose !== 'guest') {
    // A new token may belong to another customer. The write goes out again only for the one who made it.
    const same = () => session.user?.id === before.user!.id && session.generation === before.generation;
    if (!same()) return response;
    const me = await fetch(endpoint('/api/customers/me'), { credentials: 'include', headers: { Accept: 'application/json' }, signal: init.signal });
    const user = me.ok ? (await me.json()).data?.user : null;
    if (user?.id !== before.user!.id || !same()) return response;
  }
  const token = csrfToken();
  if (!token) return response;
  headers.set('X-XSRF-TOKEN', token);
  return send();
}

/** A request of the customer. A 401 means that the session is over, and every page hears of it. */
export async function customerFetch(path: string, init: RequestInit = {}, { purpose = 'protected' }: { purpose?: Purpose } = {}) {
  const { generation } = session;
  const response = await request(path, init, purpose);
  if (response.status === 401 && session.generation === generation && purpose === 'protected') {
    endSession();
    notifyCustomerChange();
  }
  return response;
}

/** A last small write while the page closes. Without a token there is nothing to send. */
export function customerKeepalive(path: string) {
  const token = csrfToken();
  if (!token) return null;
  return fetch(endpoint(path), { method: 'POST', credentials: 'include', keepalive: true, headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } });
}

let checking: Promise<void> | null = null;
/** Asks the server who is signed in. The customer stays known meanwhile, but a page of theirs is hidden until the answer. */
export function checkCustomerSession(changed = false): Promise<void> {
  if (checking && !changed) return checking;
  const { generation } = session;
  const current = (): boolean => session.generation === generation && checking === check;
  if (session.user) publish(session.user, 'checking');
  const check = customerFetch('/api/customers/me', {}, { purpose: 'session' })
    .then(async (response) => {
      if (!current()) return;
      if (response.status === 401) endSession();
      else if (response.ok) {
        const { user } = (await response.json()).data;
        if (current()) publish(user, 'ready', true);
      } else publish(session.user, 'unavailable');
    })
    .catch(() => { if (current()) publish(session.user, 'unavailable'); })
    .finally(() => { if (checking === check) checking = null; });
  checking = check;
  return check;
}

/** Whether a customer is signed in here, after the answer of the server. `checkAgain` is for a request that may have ended the session. */
export async function isSignedIn({ checkAgain = false } = {}) {
  if (checkAgain || session.status === 'checking') await checkCustomerSession();
  return session.status === 'ready' && Boolean(session.user);
}
