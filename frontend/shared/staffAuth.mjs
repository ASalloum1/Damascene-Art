import { createStaffClient } from './staffSession.mjs';

export function createStaffSession({ origin, baseUrl = '', cookie, fetcher, notify = () => {} }) {
  let generation = 0;
  let state = { user: null, status: 'checking', generation };
  let pendingCheck;
  const listeners = new Set();
  const client = createStaffClient({
    origin, baseUrl, cookie, fetcher,
    identity: () => state.user ? { id: state.user.id, generation: state.generation } : null,
  });

  function publish(user, status, advance = false) {
    if (advance) generation += 1;
    state = { user, status, generation };
    listeners.forEach((listener) => listener());
  }

  async function request(path, init, options = {}) {
    const startingGeneration = state.generation;
    const response = await client.request(path, init, options);
    if (response.status === 401 && options.purpose !== 'guest' && options.purpose !== 'session' && state.generation === startingGeneration) {
      publish(null, 'ready', true);
      notify();
    }
    return response;
  }

  function check() {
    if (pendingCheck) return pendingCheck;
    const startingGeneration = state.generation;
    publish(state.user, 'checking');
    pendingCheck = request('/api/staff/me', {}, { purpose: 'session' })
      .then(async (response) => {
        if (state.generation !== startingGeneration) return;
        if (response.status === 401) publish(null, 'ready', true);
        else if (response.ok) {
          const user = (await response.json()).data.user;
          if (state.generation === startingGeneration) publish(user, 'ready', true);
        } else publish(state.user, 'unavailable');
      })
      .catch(() => { if (state.generation === startingGeneration) publish(state.user, 'unavailable'); })
      .finally(() => { pendingCheck = null; });
    return pendingCheck;
  }

  async function login(email, password, remember) {
    const startingGeneration = state.generation;
    const response = await request('/api/staff/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, remember }),
    }, { purpose: 'guest' });
    if (response.ok) {
      const user = (await response.clone().json()).data.user;
      if (state.generation !== startingGeneration) {
        return Response.json({ code: 'session_changed' }, { status: 409 });
      }
      publish(user, 'ready', true);
      notify();
    }
    return response;
  }

  async function logout() {
    const startingGeneration = state.generation;
    const response = await request('/api/staff/logout', { method: 'POST' }, { purpose: 'session' });
    if ((response.ok || response.status === 401) && state.generation === startingGeneration) {
      publish(null, 'ready', true);
      notify();
    }
    return response;
  }

  return {
    snapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    request,
    check,
    login,
    logout,
  };
}
