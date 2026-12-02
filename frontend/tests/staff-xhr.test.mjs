import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStaffUpload } from '../shared/staffUpload.mjs';

test('staff upload refreshes stale CSRF once and keeps multipart credentials', async () => {
  let cookie = 'XSRF-STAFF=old';
  let bootstrap = 0;
  const uploads = [];
  class Xhr {
    upload = {};
    headers = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(name, value) { this.headers[name.toLowerCase()] = value; }
    getResponseHeader() { return 'application/json'; }
    send(body) {
      uploads.push({ body, headers: this.headers, credentials: this.withCredentials });
      this.status = uploads.length === 1 ? 419 : 200;
      this.responseText = uploads.length === 1 ? '{"code":"csrf_mismatch"}' : '{"data":[{"id":1}]}';
      queueMicrotask(() => this.onload());
    }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => cookie, xhr: () => new Xhr(),
    identity: () => ({ id: 1, generation: 1 }),
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) { bootstrap += 1; cookie = 'XSRF-STAFF=new'; return new Response(null, { status: 204 }); }
      return Response.json({ data: { user: { id: 1 } } });
    },
  });
  const body = new FormData(); body.append('images[]', new Blob(['x']), 'image.png');
  const progress = [];
  const response = await upload('/api/admin/products/1/images', body, (value) => progress.push(value.percent));
  assert.equal(response.status, 200);
  assert.equal(bootstrap, 1);
  assert.equal(uploads.length, 2);
  assert.equal(uploads[0].headers['x-xsrf-token'], 'old');
  assert.equal(uploads[1].headers['x-xsrf-token'], 'new');
  assert.equal(uploads[1].headers.authorization, undefined);
  assert.equal(uploads[1].credentials, true);
  assert.equal(uploads[1].body, body);
  assert.deepEqual(progress, [0, 0]);
});

test('concurrent uploads from one helper share an initial CSRF bootstrap', async () => {
  let cookie = '';
  let bootstrap = 0;
  let releaseBootstrap;
  const bootstrapGate = new Promise((resolve) => { releaseBootstrap = resolve; });
  const writes = [];
  class Xhr {
    upload = {};
    headers = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(name, value) { this.headers[name.toLowerCase()] = value; }
    getResponseHeader() { return 'application/json'; }
    send(body) {
      writes.push({ body, headers: this.headers, credentials: this.withCredentials });
      this.status = 200;
      this.responseText = '{"data":[]}';
      queueMicrotask(() => this.onload());
    }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => cookie, xhr: () => new Xhr(),
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) {
        bootstrap += 1;
        await bootstrapGate;
        cookie = 'XSRF-STAFF=token';
        return new Response(null, { status: 204 });
      }
      return Response.json({ data: { user: { id: 1 } } });
    },
  });
  const body = new FormData(); body.append('images[]', new Blob(['x']), 'image.png');

  const pending = [
    upload('/api/admin/products/1/images', body, () => {}),
    upload('/api/admin/products/2/images', body, () => {}),
  ];
  releaseBootstrap();
  const responses = await Promise.all(pending);

  assert.equal(bootstrap, 1);
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);
  assert.equal(writes.length, 2);
  assert.ok(writes.every(({ headers, credentials }) => headers['x-xsrf-token'] === 'token' && credentials));
});

test('concurrent uploads share one CSRF refresh after parallel 419 responses', async () => {
  let cookie = 'XSRF-STAFF=old';
  let bootstrap = 0;
  let releaseBootstrap;
  const bootstrapGate = new Promise((resolve) => { releaseBootstrap = resolve; });
  let writes = 0;
  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() {
      writes += 1;
      this.status = writes <= 2 ? 419 : 200;
      this.responseText = writes <= 2 ? '{"code":"csrf_mismatch"}' : '{"data":[]}';
      queueMicrotask(() => this.onload());
    }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => cookie, xhr: () => new Xhr(),
    identity: () => ({ id: 1, generation: 1 }),
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) {
        bootstrap += 1;
        await bootstrapGate;
        cookie = 'XSRF-STAFF=new';
        return new Response(null, { status: 204 });
      }
      return Response.json({ data: { user: { id: 1 } } });
    },
  });
  const body = new FormData(); body.append('images[]', new Blob(['x']), 'image.png');

  const pending = [
    upload('/api/admin/products/1/images', body, () => {}),
    upload('/api/admin/products/2/images', body, () => {}),
  ];
  releaseBootstrap();
  const responses = await Promise.all(pending);

  assert.equal(bootstrap, 1);
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);
  assert.equal(writes, 4);
});

test('concurrent uploads keep progress callbacks and abort signals isolated', async () => {
  const progress = { first: [], second: [] };
  const firstController = new AbortController();
  let firstXhr;
  class Xhr {
    upload = {};
    open(_method, url) { this.url = url; }
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() {
      this.upload.onprogress({ lengthComputable: true, loaded: this.url.includes('/1/images') ? 25 : 75, total: 100 });
      if (this.url.includes('/1/images')) {
        firstXhr = this;
        return;
      }
      this.status = 200;
      this.responseText = '{"data":[]}';
      queueMicrotask(() => this.onload());
    }
    abort() { this.aborted = true; this.onabort(); }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => 'XSRF-STAFF=token', xhr: () => new Xhr(),
    fetcher: async () => { throw new Error('unexpected fetch'); },
  });
  const body = new FormData(); body.append('images[]', new Blob(['x']), 'image.png');

  const first = upload('/api/admin/products/1/images', body, ({ percent }) => progress.first.push(percent), firstController.signal);
  const second = upload('/api/admin/products/2/images', body, ({ percent }) => progress.second.push(percent));
  firstController.abort();
  const [firstResult, secondResult] = await Promise.allSettled([first, second]);

  assert.equal(firstResult.status, 'rejected');
  assert.equal(firstResult.reason.name, 'AbortError');
  assert.equal(secondResult.status, 'fulfilled');
  assert.equal(secondResult.value.status, 200);
  assert.equal(firstXhr.aborted, true);
  assert.deepEqual(progress.first, [0, 25]);
  assert.deepEqual(progress.second, [0, 75]);
});

test('upload stops when aborted during CSRF refresh', async () => {
  let cookie = 'XSRF-STAFF=old';
  let writes = 0;
  const controller = new AbortController();
  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() { writes += 1; this.status = 419; this.responseText = '{"code":"csrf_mismatch"}'; queueMicrotask(() => this.onload()); }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => cookie, xhr: () => new Xhr(),
    identity: () => ({ id: 1, generation: 1 }),
    fetcher: async () => { cookie = 'XSRF-STAFF=new'; controller.abort(); return new Response(null, { status: 204 }); },
  });
  await assert.rejects(() => upload('/api/admin/products/1/images', new FormData(), () => {}, controller.signal), { name: 'AbortError' });
  assert.equal(writes, 1);
});

test('network ambiguity does not retry an upload', async () => {
  let writes = 0;
  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    send() { writes += 1; queueMicrotask(() => this.onerror()); }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => 'XSRF-STAFF=value', xhr: () => new Xhr(),
    identity: () => ({ id: 1, generation: 1 }), fetcher: async () => { throw new Error('unexpected refresh'); },
  });
  await assert.rejects(() => upload('/api/admin/products/1/images', new FormData(), () => {}));
  assert.equal(writes, 1);
});

test('aborting the retried upload stops without another dispatch', async () => {
  let cookie = 'XSRF-STAFF=old';
  let writes = 0;
  const controller = new AbortController();
  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    abort() { this.onabort(); }
    send() {
      writes += 1;
      if (writes === 1) { this.status = 419; this.responseText = '{"code":"csrf_mismatch"}'; queueMicrotask(() => this.onload()); }
      else queueMicrotask(() => controller.abort());
    }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => cookie, xhr: () => new Xhr(),
    identity: () => ({ id: 1, generation: 1 }),
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) { cookie = 'XSRF-STAFF=new'; return new Response(null, { status: 204 }); }
      return Response.json({ data: { user: { id: 1 } } });
    },
  });
  await assert.rejects(() => upload('/api/admin/products/1/images', new FormData(), () => {}, controller.signal), { name: 'AbortError' });
  assert.equal(writes, 2);
});

test('a second CSRF mismatch is returned without another retry', async () => {
  let cookie = 'XSRF-STAFF=old';
  let writes = 0;
  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() { writes += 1; this.status = 419; this.responseText = '{"code":"csrf_mismatch"}'; queueMicrotask(() => this.onload()); }
  }
  const upload = createStaffUpload({ origin: 'http://localhost:5173', cookie: () => cookie, xhr: () => new Xhr(),
    identity: () => ({ id: 1, generation: 1 }),
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) { cookie = 'XSRF-STAFF=new'; return new Response(null, { status: 204 }); }
      return Response.json({ data: { user: { id: 1 } } });
    },
  });
  assert.equal((await upload('/api/admin/products/1/images', new FormData(), () => {})).status, 419);
  assert.equal(writes, 2);
});
