import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openScannerCamera } from '../src/utils/scannerCamera.js';

test('requests rear camera and quality together, preserving constraints for focus', async () => {
  const requests = [];
  const constraints = { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } };
  let applied;
  const track = { getCapabilities: () => ({ focusMode: ['continuous'] }), getConstraints: () => constraints, applyConstraints: async (value) => { applied = value; } };
  const stream = { getVideoTracks: () => [track] };
  assert.equal(await openScannerCamera({ getUserMedia: async (value) => { requests.push(value); return stream; } }), stream);
  assert.deepEqual(requests, [{ video: constraints }]);
  assert.deepEqual(applied, { ...constraints, advanced: [{ focusMode: 'continuous' }] });
});

test('retries only overconstrained quality without changing camera selection', async () => {
  const requests = [];
  const stream = { getVideoTracks: () => [{}] };
  const result = await openScannerCamera({ getUserMedia: async (value) => {
    requests.push(value);
    if (requests.length === 1) throw Object.assign(new Error(), { name: 'OverconstrainedError' });
    return stream;
  } });
  assert.equal(result, stream);
  assert.deepEqual(requests[1], { video: { facingMode: 'environment' } });
});

test('permission errors do not retry and unsupported focus leaves stream usable', async () => {
  let calls = 0;
  await assert.rejects(openScannerCamera({ getUserMedia: async () => { calls++; throw Object.assign(new Error(), { name: 'NotAllowedError' }); } }), { name: 'NotAllowedError' });
  assert.equal(calls, 1);
  const stream = { getVideoTracks: () => [{ getCapabilities: () => ({ focusMode: ['continuous'] }), getConstraints: () => ({}), applyConstraints: async () => { throw new Error(); } }] };
  assert.equal(await openScannerCamera({ getUserMedia: async () => stream }), stream);
});
