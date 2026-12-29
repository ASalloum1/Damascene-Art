// What a request of the customer asks of a browser (src/lib/customer.ts), for `node --test`: the page with its
// language and its CSRF cookie, and an answer to every request. `location` comes from ../load.mjs.

/**
 * `answer` gets each request as it is recorded in `calls` and gives a Response, or throws as an offline browser does.
 * `page.cookie` can be changed while the test runs. Everything is put back when the test `t` ends.
 */
export function standIn(t, answer, { cookie = 'XSRF-CUSTOMER=token', lang = 'ar' } = {}) {
  const calls = [], page = { cookie, documentElement: { lang } };
  globalThis.document = page;
  t.after(() => { delete globalThis.document; });
  t.mock.method(globalThis, 'fetch', async (address, { method = 'GET', headers, body, ...rest } = {}) => {
    const { href, pathname, search } = new URL(address, location.origin);
    const call = { ...rest, href, path: `${pathname}${search}`, method, headers: new Headers(headers), body: typeof body === 'string' ? JSON.parse(body) : body };
    calls.push(call);
    await null; // an answer is never here while the request is still being sent
    return answer(call);
  });
  return { calls, page };
}

/** The error of a request that has to fail. */
export const failure = (request) => request.then(() => { throw new Error('This request had to fail.'); }, (error) => error);
