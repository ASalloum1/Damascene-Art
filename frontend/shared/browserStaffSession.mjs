import { createStaffSession } from './staffAuth.mjs';

const eventKey = 'damascene-staff-session-event';
export const staffSession = createStaffSession({
  baseUrl: '',
  origin: window.location.origin,
  cookie: () => document.cookie,
  fetcher: (...args) => fetch(...args),
  notify() {
    try { localStorage.setItem(eventKey, globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`); } catch { /* Focus will recheck. */ }
  },
});

window.addEventListener('storage', (event) => { if (event.key === eventKey) staffSession.check(); });
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  const root = document.getElementById('root');
  // The check starts first: its listeners read the page's focus and scrolling, which hiding it drops.
  const checked = staffSession.check();
  if (root) root.hidden = true;
  void checked.finally(() => { if (root) root.hidden = false; });
});
window.addEventListener('focus', () => staffSession.check());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') staffSession.check(); });
