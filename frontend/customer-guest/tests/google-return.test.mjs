import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { captureGoogleReturn, rememberPageBeforeGoogle, takeGoogleReturn } from '../src/pages/customerAccount/login/googleReturnAddress.js';

// #390: what Google adds to the address of /login/google leaves it before the page asks the server anything.
let stored;
let opened;

/** A browser that opened `address`. */
function open(address, historyState = null) {
  opened = new URL(address, 'http://localhost:5173');
  globalThis.window = {
    location: opened,
    history: {
      state: historyState,
      replaceState(state, _title, url) { this.state = state; opened = new URL(url, opened); window.location = opened; },
    },
    sessionStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: (key) => stored.delete(key),
    },
  };
}

beforeEach(() => { stored = new Map(); });
afterEach(() => { takeGoogleReturn(); delete globalThis.window; });

test('the code and the state leave the address at once, and the page gets them once', () => {
  open('/login/google?state=the-state&code=4%2Fthe-code&scope=email&authuser=0&prompt=none');
  captureGoogleReturn();

  assert.equal(opened.href, 'http://localhost:5173/login/google');
  assert.deepEqual(takeGoogleReturn(), { state: 'the-state', code: '4/the-code' });
  assert.equal(takeGoogleReturn(), null);
});

test('a customer who cancels at Google is not a failure of Google', () => {
  open('/login/google?error=access_denied&state=the-state');
  captureGoogleReturn();
  assert.deepEqual(takeGoogleReturn(), { problem: 'cancelled' });
  assert.equal(opened.search, '');

  open('/login/google/?error=server_error&state=the-state');
  captureGoogleReturn();
  assert.deepEqual(takeGoogleReturn(), { problem: 'google_unavailable' });
  assert.equal(opened.search, '');
});

test('a visit without an answer, or to another page, changes nothing', () => {
  for (const address of ['/login/google', '/login/google?code=only-a-code', '/login?code=a&state=b', '/search?q=code&code=a&state=b']) {
    open(address);
    captureGoogleReturn();
    assert.equal(takeGoogleReturn(), null, address);
    assert.equal(opened.search.includes('code=a'), address.includes('code=a'), address);
  }
});

test('the page the customer wanted waits in this tab and comes back once', () => {
  const wanted = { intendedPage: 'my-orders', intendedParams: { orderId: '12' }, hash: null };
  open('/login', { returnTo: wanted });
  rememberPageBeforeGoogle();
  open('/login/google?state=s&code=c');
  captureGoogleReturn();
  assert.deepEqual(window.history.state, { returnTo: wanted });

  takeGoogleReturn();
  open('/login/google?state=s&code=c');
  captureGoogleReturn();
  assert.deepEqual(window.history.state, { returnTo: null });
});

test('a sign-in that nobody was sent to forgets the page of an earlier one', () => {
  open('/login', { returnTo: { intendedPage: 'cart' } });
  rememberPageBeforeGoogle();
  open('/login', { returnTo: null });
  rememberPageBeforeGoogle();
  open('/login/google?state=s&code=c');
  captureGoogleReturn();
  assert.deepEqual(window.history.state, { returnTo: null });
});

test('a browser without storage still signs in', () => {
  const refuse = () => { throw new Error('denied'); };
  open('/login', { returnTo: { intendedPage: 'cart' } });
  window.sessionStorage = { getItem: refuse, setItem: refuse, removeItem: refuse };
  rememberPageBeforeGoogle();
  open('/login/google?state=s&code=c');
  window.sessionStorage = { getItem: refuse, setItem: refuse, removeItem: refuse };
  captureGoogleReturn();
  assert.deepEqual(takeGoogleReturn(), { state: 's', code: 'c' });
  assert.equal(opened.search, '');
});
