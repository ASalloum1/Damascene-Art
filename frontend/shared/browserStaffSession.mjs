import { createStaffSession } from './staffAuth.mjs';

const eventKey = 'damascene-staff-session-event';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('damascene-staff-session');
export const staffSession = createStaffSession({
  origin: window.location.origin,
  cookie: () => document.cookie,
  fetcher: (...args) => fetch(...args),
  notify() {
    if (channel) channel.postMessage({ scope: 'staff' });
    else {
      try { localStorage.setItem(eventKey, globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`); } catch { /* Focus will recheck. */ }
    }
  },
});

channel?.addEventListener('message', () => staffSession.check());
window.addEventListener('storage', (event) => { if (event.key === eventKey) staffSession.check(); });
window.addEventListener('pageshow', (event) => { if (event.persisted) staffSession.check(); });
window.addEventListener('focus', () => staffSession.check());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') staffSession.check(); });
