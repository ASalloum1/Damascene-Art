import assert from 'node:assert/strict';
import test from 'node:test';
import { createNotificationsReader } from './staffNotificationsReader.mjs';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Records what the hook's state would end up as, and every signal a load received.
function harness() {
  const state = { notifications: [], loading: false, error: '' };
  const loads = [];
  const loadNotifications = (signal) => {
    const pending = deferred();
    loads.push({ signal, ...pending });
    return pending.promise;
  };
  const options = (extra = {}) => ({
    loadNotifications,
    setNotifications: (value) => { state.notifications = value; },
    setLoading: (value) => { state.loading = value; },
    setError: (value) => { state.error = value; },
    failureMessage: 'Could not load notifications.',
    logContext: 'Test',
    ...extra,
  });
  return { state, loads, options };
}

const abortError = () => Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });

test('a newer read wins when the earlier read answers last', async () => {
  const { state, loads, options } = harness();
  const reader = createNotificationsReader();

  const first = reader.read(options());
  const second = reader.read(options());
  assert.equal(loads.length, 2);

  loads[1].resolve({ notifications: [{ id: 2, read: false }] });
  await second;
  assert.deepEqual(state.notifications, [{ id: 2, read: false }]);
  assert.equal(state.loading, false);

  // Even if the earlier read's server answer still arrives, it changes nothing.
  loads[0].resolve({ notifications: [{ id: 1, read: false }] });
  await first;
  assert.deepEqual(state.notifications, [{ id: 2, read: false }]);
  assert.equal(state.loading, false);
  assert.equal(state.error, '');
  assert.equal(loads[0].signal?.aborted, true, 'the earlier load is aborted');
});

test('an earlier read that fails late shows no error over the newer list', async () => {
  const { state, loads, options } = harness();
  const reader = createNotificationsReader();

  const first = reader.read(options());
  const second = reader.read(options());
  loads[1].resolve({ notifications: [{ id: 2, read: true }] });
  await second;

  loads[0].reject(abortError());
  await first;
  assert.deepEqual(state.notifications, [{ id: 2, read: true }]);
  assert.equal(state.error, '');
  assert.equal(state.loading, false);
});

test('loading stays on while the newest read is still pending', async () => {
  const { state, loads, options } = harness();
  const reader = createNotificationsReader();

  const first = reader.read(options());
  const second = reader.read(options());
  loads[0].resolve({ notifications: [{ id: 1, read: false }] });
  await first;
  assert.equal(state.loading, true);
  assert.deepEqual(state.notifications, []);

  loads[1].resolve({ notifications: [{ id: 2, read: false }] });
  await second;
  assert.equal(state.loading, false);
  assert.deepEqual(state.notifications, [{ id: 2, read: false }]);
});

test('a caller signal still cancels its own read', async () => {
  const { state, loads, options } = harness();
  const reader = createNotificationsReader();
  const controller = new AbortController();

  const pending = reader.read(options({ signal: controller.signal }));
  controller.abort();
  assert.equal(loads[0].signal?.aborted, true);
  loads[0].reject(abortError());
  await pending;
  assert.deepEqual(state.notifications, []);
  assert.equal(state.error, '');
});

test('the newest read reports its own failure', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => { logged.push(args); });
  const { state, loads, options } = harness();
  const reader = createNotificationsReader();

  const pending = reader.read(options());
  loads[0].reject(Object.assign(new Error('Server error'), { status: 500 }));
  await pending;
  assert.equal(state.error, 'Could not load notifications.');
  assert.equal(state.loading, false);
  assert.deepEqual(logged, [[
    'Test.refreshNotifications: failed to load notifications',
    { status: 500, message: 'Server error' },
  ]]);
});
