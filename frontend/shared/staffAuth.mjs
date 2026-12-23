import { createStaffClient } from './staffSession.mjs';

export function staffIdentityKey(user) {
  if (!user) return null;
  return JSON.stringify([
    user.id ?? null,
    user.type ?? user.actor_type ?? null,
    user.actor_profile_id ?? null,
    user.store_id ?? user.store?.id ?? null,
  ]);
}

export function createStaffSession({ origin, baseUrl = '', cookie, fetcher, notify = () => {} }) {
  let generation = 0;
  let revision = 0;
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
      revision += 1;
      publish(null, 'ready', true);
      notify();
    }
    return response;
  }

  function check() {
    if (pendingCheck) return pendingCheck;
    const startingRevision = ++revision;
    const startingGeneration = state.generation;
    // Kept through a failed check too, so the retry confirms the same session.
    const previousUser = state.user;
    // No answer says who is signed in: only the server's refusal or another identity ends a confirmed session.
    const fail = () => publish(previousUser, 'unavailable');
    publish(previousUser, previousUser ? 'refreshing' : 'checking');
    pendingCheck = request('/api/staff/me', {}, { purpose: 'session' })
      .then(async (response) => {
        if (state.generation !== startingGeneration || revision !== startingRevision) return;
        if (response.status === 401 || (previousUser && response.status === 403)) publish(null, 'ready', Boolean(previousUser));
        else if (response.ok) {
          const user = (await response.json()).data.user;
          if (state.generation === startingGeneration && revision === startingRevision) {
            const sameIdentity = staffIdentityKey(previousUser) === staffIdentityKey(user);
            publish(user, 'ready', !sameIdentity);
            if (!sameIdentity) notify();
          }
        } else fail();
      })
      .catch(() => { if (state.generation === startingGeneration && revision === startingRevision) fail(); })
      .finally(() => { pendingCheck = null; });
    return pendingCheck;
  }

  async function login(email, password, remember) {
    const startingRevision = ++revision;
    const startingGeneration = state.generation;
    const response = await request('/api/staff/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, remember }),
    }, { purpose: 'guest' });
    if (response.ok) {
      const user = (await response.clone().json()).data.user;
      if (state.generation !== startingGeneration || revision !== startingRevision) {
        return Response.json({ code: 'session_changed' }, { status: 409 });
      }
      publish(user, 'ready', true);
      notify();
    }
    return response;
  }

  async function logout() {
    const startingRevision = ++revision;
    const startingGeneration = state.generation;
    const response = await request('/api/staff/logout', { method: 'POST' }, { purpose: 'session' });
    if ((response.ok || response.status === 401) && state.generation === startingGeneration && revision === startingRevision) {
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
