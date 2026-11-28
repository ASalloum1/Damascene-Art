import { API_CONFIG } from '../config/api.config.js';
import { createCustomerClient } from './customerSession.js';

let generation = 0;
function readLegacyIdentity() {
  try {
    if (!localStorage.getItem('token') && !localStorage.getItem('user')) return null;
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return null;
  }
}

let snapshot = { user: API_CONFIG.CUSTOMER_SESSION_PREVIEW ? null : readLegacyIdentity(), status: API_CONFIG.CUSTOMER_SESSION_PREVIEW ? 'checking' : 'ready', generation };
const listeners = new Set();

function publish(user, status, advance = false) {
  if (advance) generation += 1;
  snapshot = { user, status, generation };
  listeners.forEach((listener) => listener());
}

export function customerSessionSnapshot() {
  return snapshot;
}

export function subscribeCustomerSession(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function confirmCustomer(user) {
  publish(user, 'ready', true);
}

export function clearCustomer() {
  publish(null, 'ready', true);
}

export function notifyCustomerChange() {
  if (!API_CONFIG.CUSTOMER_SESSION_PREVIEW) return;
  const event = { scope: 'customer', id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}` };
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('damascene-customer-session');
    channel.postMessage(event);
    channel.close();
  } else {
    try { localStorage.setItem('damascene-customer-session-event', JSON.stringify(event)); } catch { /* Recheck on focus. */ }
  }
}

const client = createCustomerClient({
  baseUrl: API_CONFIG.BASE_URL,
  origin: window.location.origin,
  cookie: () => document.cookie,
  fetcher: (...args) => fetch(...args),
  identity: () => snapshot.user ? { id: snapshot.user.id, generation: snapshot.generation } : null,
});

export async function customerFetch(input, init = {}, options = {}) {
  const trusted = new URL(API_CONFIG.BASE_URL || '/', window.location.origin);
  const target = new URL(input, trusted);
  if (target.origin !== trusted.origin) throw new TypeError('The API origin is not trusted.');
  const headers = new Headers(init.headers);
  if (!API_CONFIG.CUSTOMER_SESSION_PREVIEW) {
    const token = options.purpose === 'guest' ? null : (localStorage.getItem('token') || API_CONFIG.BEARER_TOKEN);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(target, { ...init, headers, credentials: 'omit' });
  }
  headers.delete('Authorization');
  const startingGeneration = snapshot.generation;
  const response = await client.request(`${target.pathname}${target.search}`, { ...init, headers }, options);
  if (response.status === 401 && snapshot.generation === startingGeneration && options.purpose !== 'guest' && options.purpose !== 'session') {
    clearCustomer();
    notifyCustomerChange();
  }
  return response;
}

let pendingCheck;
export function checkCustomerSession() {
  if (!API_CONFIG.CUSTOMER_SESSION_PREVIEW) {
    publish(readLegacyIdentity(), 'ready');
    return Promise.resolve();
  }
  if (pendingCheck) return pendingCheck;
  const startingGeneration = snapshot.generation;
  if (snapshot.user) publish(snapshot.user, 'checking');
  pendingCheck = customerFetch('/api/customers/me', {}, { purpose: 'session' })
    .then(async (response) => {
      if (snapshot.generation !== startingGeneration) return;
      if (response.status === 401) publish(null, 'ready', true);
      else if (response.ok) {
        const user = (await response.json()).data.user;
        if (snapshot.generation === startingGeneration) publish(user, 'ready', true);
      }
      else publish(snapshot.user, 'unavailable');
    })
    .catch(() => {
      if (snapshot.generation === startingGeneration) publish(snapshot.user, 'unavailable');
    })
    .finally(() => { pendingCheck = null; });
  return pendingCheck;
}
