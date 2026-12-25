import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countCalls, countProviderCalls } from '../live/calls.mjs';

const SCENE_LOG = [
  'INFO:     Started server process [3222577]',
  'INFO:     Application startup complete.',
  'INFO:     127.0.0.1:46190 - "GET /health HTTP/1.1" 200 OK',
  'INFO:     127.0.0.1:46191 - "GET /themes HTTP/1.1" 200 OK',
  'INFO:     127.0.0.1:46192 - "POST /marketing HTTP/1.1" 200 OK',
  'scene: model call failed (ServerError, status=503)',
  'INFO:     127.0.0.1:46193 - "POST /customer-edit HTTP/1.1" 503 Service Unavailable',
  'INFO:     127.0.0.1:46194 - "POST /customer-edit HTTP/1.1" 200 OK',
  'INFO:     127.0.0.1:46195 - "POST /marketing?debug=1 HTTP/1.1" 200 OK',
  'INFO:     Shutting down',
].join('\n');

test('every request a service answered is counted by route and status, health checks left out', () => {
  assert.deepEqual(countCalls(SCENE_LOG), {
    'GET /themes': { total: 1, byStatus: { 200: 1 } },
    'POST /marketing': { total: 2, byStatus: { 200: 2 } },
    'POST /customer-edit': { total: 2, byStatus: { 200: 1, 503: 1 } },
  });
});

test('the restorations a round asked about are counted together, not one line for each', () => {
  const log = ['a', 'b'].flatMap((letter) => [
    'INFO:     127.0.0.1:1 - "POST /restorations HTTP/1.1" 202 Accepted',
    `INFO:     127.0.0.1:2 - "GET /restorations/${letter.repeat(32)} HTTP/1.1" 200 OK`,
    `INFO:     127.0.0.1:3 - "GET /restorations/${letter.repeat(32)}/image HTTP/1.1" 200 OK`,
  ]).join('\n');
  assert.deepEqual(countCalls(log), {
    'POST /restorations': { total: 2, byStatus: { 202: 2 } },
    'GET /restorations/{id}': { total: 2, byStatus: { 200: 2 } },
    'GET /restorations/{id}/image': { total: 2, byStatus: { 200: 2 } },
  });
});

test('a log with no requests counts nothing', () => {
  assert.deepEqual(countCalls('INFO:     Application startup complete.\n'), {});
  assert.deepEqual(countCalls(''), {});
});

test('requests a service sent to its model provider are counted by model and status', () => {
  const log = [
    'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 200 OK"',
    'INFO:     127.0.0.1:46518 - "POST /customer-edit HTTP/1.1" 200 OK',
    'INFO:httpx:HTTP Request: POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent "HTTP/1.1 503 Service Unavailable"',
    'INFO:httpx:HTTP Request: GET https://generativelanguage.googleapis.com/v1beta/models "HTTP/1.1 200 OK"',
  ].join('\n');
  assert.deepEqual(countProviderCalls(log), {
    'gemini-3.1-flash-lite-image': { total: 2, byStatus: { 200: 1, 503: 1 } },
  });
  assert.deepEqual(countProviderCalls(SCENE_LOG), {});
});
