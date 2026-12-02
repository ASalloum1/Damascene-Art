import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.window = {
  location: { origin: 'http://localhost:5173' },
  addEventListener() {},
};
globalThis.document = {
  cookie: '',
  visibilityState: 'visible',
  addEventListener() {},
  getElementById() { return null; },
};
globalThis.localStorage = { setItem() {} };

const { upload } = await import('../src/api/productImagesApi.js');

test('exported image upload shares one CSRF bootstrap across concurrent calls', async () => {
  let releaseBootstrap;
  const bootstrapGate = new Promise((resolve) => { releaseBootstrap = resolve; });
  let bootstrapCalls = 0;
  const writes = [];
  globalThis.fetch = async (url) => {
    if (url.endsWith('/csrf-cookie')) {
      bootstrapCalls += 1;
      await bootstrapGate;
      document.cookie = 'XSRF-STAFF=token';
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected fetch request: ${url}`);
  };

  class Xhr {
    upload = {};
    headers = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(name, value) { this.headers[name.toLowerCase()] = value; }
    getResponseHeader() { return 'application/json'; }
    send(body) {
      writes.push({ body, url: this.url, headers: this.headers });
      const loaded = this.url.includes('/products/101/') ? 25 : 75;
      this.upload.onprogress({ lengthComputable: true, loaded, total: 100 });
      this.status = 201;
      this.responseText = JSON.stringify({ data: [{ product_id: Number(this.url.match(/products\/(\d+)/)?.[1]) }] });
      queueMicrotask(() => this.onload());
    }
  }
  globalThis.XMLHttpRequest = Xhr;

  const progress = { first: [], second: [] };
  const first = upload(101, [new File(['a'], 'first.png')], {
    onProgress: ({ percent }) => progress.first.push(percent),
  });
  const second = upload(102, [new File(['b'], 'second.png')], {
    onProgress: ({ percent }) => progress.second.push(percent),
  });

  assert.equal(bootstrapCalls, 1, 'the app API must reuse its staff upload helper');
  releaseBootstrap();
  const results = await Promise.all([first, second]);

  assert.deepEqual(results.map(([image]) => image.product_id), [101, 102]);
  assert.equal(writes.length, 2);
  assert.ok(writes.every(({ headers }) => headers['x-xsrf-token'] === 'token'));
  assert.deepEqual(progress.first, [0, 25, 100]);
  assert.deepEqual(progress.second, [0, 75, 100]);
});

test('exported image upload keeps cancellation scoped to its request', async () => {
  document.cookie = 'XSRF-STAFF=token';
  const requests = [];
  class Xhr {
    upload = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() {
      requests.push(this);
      const loaded = this.url.includes('/products/103/') ? 20 : 80;
      this.upload.onprogress({ lengthComputable: true, loaded, total: 100 });
      if (this.url.includes('/products/103/')) return;
      this.status = 200;
      this.responseText = '{"data":[]}';
      queueMicrotask(() => this.onload());
    }
    abort() { this.wasAborted = true; this.onabort(); }
  }
  globalThis.XMLHttpRequest = Xhr;

  const controller = new AbortController();
  const progress = { cancelled: [], completed: [] };
  const cancelled = upload(103, [new File(['c'], 'cancel.png')], {
    signal: controller.signal,
    onProgress: ({ percent }) => progress.cancelled.push(percent),
  });
  const completed = upload(104, [new File(['d'], 'complete.png')], {
    onProgress: ({ percent }) => progress.completed.push(percent),
  });
  controller.abort();

  const [cancelledResult, completedResult] = await Promise.allSettled([cancelled, completed]);
  assert.equal(cancelledResult.status, 'rejected');
  assert.equal(cancelledResult.reason.name, 'AbortError');
  assert.deepEqual(completedResult, { status: 'fulfilled', value: [] });
  assert.equal(requests[0].wasAborted, true);
  assert.equal(requests[1].wasAborted, undefined);
  assert.deepEqual(progress.cancelled, [0, 20]);
  assert.deepEqual(progress.completed, [0, 80, 100]);
});
