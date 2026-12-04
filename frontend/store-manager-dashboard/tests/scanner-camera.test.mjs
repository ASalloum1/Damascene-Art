import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PREFERENCE_KEY,
  getCameraSource,
  openScannerCamera,
  rememberSuccessfulCamera,
} from '../src/utils/scannerCamera.js';

function makeStorage(initial = null, values = new Map()) {
  if (initial) values.set(CAMERA_PREFERENCE_KEY, initial);
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    read: () => JSON.parse(values.get(CAMERA_PREFERENCE_KEY) || 'null'),
    reopened: () => makeStorage(null, values),
  };
}

function makeStream({
  deviceId = 'rear-1',
  facingMode = 'environment',
  focusMode = ['continuous'],
  settingsId = deviceId,
  constraints = { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 960 } },
} = {}) {
  let stopped = false;
  let applied;
  const track = {
    getSettings: () => ({ deviceId: settingsId, facingMode }),
    getCapabilities: () => ({ focusMode }),
    getConstraints: () => constraints,
    applyConstraints: async (value) => { applied = value; },
    stop: () => { stopped = true; },
    get stopped() { return stopped; },
    get applied() { return applied; },
  };
  return { getVideoTracks: () => [track], getTracks: () => [track], track };
}

test('starts on the environment default at ideal resolution and preserves constraints for focus', async () => {
  const requests = [];
  const stream = makeStream({ constraints: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
  assert.equal(await openScannerCamera({ getUserMedia: async (value) => { requests.push(value); return stream; } }, makeStorage()), stream);
  assert.deepEqual(requests, [{ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } }]);
  assert.deepEqual(stream.track.applied, {
    ...requests[0].video,
    advanced: [{ focusMode: 'continuous' }],
  });
});

test('remembers only a real rear source and reuses its exact id on the next start', async () => {
  const storage = makeStorage();
  assert.equal(rememberSuccessfulCamera(storage, { deviceId: 'rear-1', facingMode: 'environment' }), true);
  assert.deepEqual(storage.read(), { version: 1, deviceId: 'rear-1' });
  assert.equal(rememberSuccessfulCamera(storage, { deviceId: 'front-1', facingMode: 'user' }), false);
  assert.deepEqual(storage.read(), { version: 1, deviceId: 'rear-1' });

  const requests = [];
  const stream = makeStream();
  await openScannerCamera({ getUserMedia: async (value) => { requests.push(value); return stream; } }, storage.reopened());
  assert.deepEqual(requests[0], { video: { deviceId: { exact: 'rear-1' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
  assert.deepEqual(getCameraSource(stream), { deviceId: 'rear-1', facingMode: 'environment' });
});

test('a missing preferred source falls back once to environment', async () => {
  const storage = makeStorage(JSON.stringify({ version: 1, deviceId: 'stale-id' }));
  const requests = [];
  const stream = makeStream();
  await openScannerCamera({ getUserMedia: async (value) => {
    requests.push(value);
    if (requests.length === 1) throw Object.assign(new Error(), { name: 'OverconstrainedError', constraint: 'deviceId' });
    return stream;
  } }, storage);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
});

test('an invalid or retired preference uses the environment default', async () => {
  for (const value of ['not-json', JSON.stringify({ version: 2, deviceId: 'old-format' })]) {
    const storage = makeStorage(value);
    const requests = [];
    await openScannerCamera({ getUserMedia: async (constraints) => { requests.push(constraints); return makeStream(); } }, storage);
    assert.deepEqual(requests, [{ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } }]);
  }
});

test('permission and busy errors on a preferred source do not cycle to another camera', async () => {
  for (const name of ['NotAllowedError', 'NotReadableError']) {
    const storage = makeStorage(JSON.stringify({ version: 1, deviceId: 'preferred-rear' }));
    const requests = [];
    await assert.rejects(openScannerCamera({ getUserMedia: async (constraints) => {
      requests.push(constraints);
      throw Object.assign(new Error(), { name });
    } }, storage), { name });
    assert.deepEqual(requests, [{ video: { deviceId: { exact: 'preferred-rear' }, width: { ideal: 1280 }, height: { ideal: 960 } } }]);
  }
});

test('quality fallback retries the same source without dimensions', async () => {
  const storage = makeStorage(JSON.stringify({ version: 1, deviceId: 'rear-1' }));
  const requests = [];
  const stream = makeStream();
  await openScannerCamera({ getUserMedia: async (value) => {
    requests.push(value);
    if (requests.length === 1) throw Object.assign(new Error(), { name: 'OverconstrainedError', constraint: 'width' });
    return stream;
  } }, storage);
  assert.deepEqual(requests, [
    { video: { deviceId: { exact: 'rear-1' }, width: { ideal: 1280 }, height: { ideal: 960 } } },
    { video: { deviceId: { exact: 'rear-1' } } },
  ]);
});

test('a reported front source is released and the rear default is tried once', async () => {
  const storage = makeStorage(JSON.stringify({ version: 1, deviceId: 'changed-id' }));
  const requests = [];
  const front = makeStream({ deviceId: 'changed-id', facingMode: 'user' });
  const rear = makeStream();
  await openScannerCamera({ getUserMedia: async (value) => {
    requests.push(value);
    return requests.length === 1 ? front : rear;
  } }, storage);
  assert.equal(front.track.stopped, true);
  assert.deepEqual(requests[1], { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
});

test('a browser-reported front default is stopped and rejected without cycling sources', async () => {
  const front = makeStream({ facingMode: 'user' });
  let requests = 0;
  await assert.rejects(openScannerCamera({ getUserMedia: async () => { requests++; return front; } }, makeStorage()), /Rear-facing camera unavailable/);
  assert.equal(requests, 1);
  assert.equal(front.track.stopped, true);
});

test('an obsolete preferred-camera acquisition is released without opening a fallback', async () => {
  const storage = makeStorage(JSON.stringify({ version: 1, deviceId: 'preferred-rear' }));
  const stream = makeStream();
  const requests = [];
  const result = await openScannerCamera({ getUserMedia: async (constraints) => { requests.push(constraints); return stream; } }, storage, () => false);
  assert.equal(result, null);
  assert.equal(stream.track.stopped, true);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], { video: { deviceId: { exact: 'preferred-rear' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
});

test('permission and busy errors do not trigger camera cycling; unsupported focus is harmless', async () => {
  for (const name of ['NotAllowedError', 'NotReadableError']) {
    let calls = 0;
    await assert.rejects(openScannerCamera({ getUserMedia: async () => { calls++; throw Object.assign(new Error(), { name }); } }, makeStorage()), { name });
    assert.equal(calls, 1);
  }

  const stream = makeStream({ focusMode: [] });
  assert.equal(await openScannerCamera({ getUserMedia: async () => stream }, makeStorage()), stream);
  assert.equal(stream.track.applied, undefined);
});
