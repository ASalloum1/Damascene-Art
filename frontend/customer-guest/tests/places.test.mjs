import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { captureGoogleReturn, forgetWay, keepWay, keptWay, rememberPageBeforeGoogle, safePlace, takeGoogleReturn, wayIn } = await load('lib/places.ts');

test('signing in from a page leads back to it', () => {
  assert.deepEqual(wayIn({ pathname: '/shop', search: '?category=4', state: null }), { from: '/shop?category=4' });
});
test('signing in from a page of signing in leads on to where the customer was going, never back to the emailed link', () => {
  for (const pathname of ['/check-email', '/activate', '/reset-password', '/confirm-email/', '/login']) assert.deepEqual(wayIn({ pathname, search: '', state: null }), {}, pathname);
  const way = { from: '/products/6', add: { product: 6, count: 2 } };
  assert.deepEqual(wayIn({ pathname: '/check-email', search: '', state: way }), way);
});
test('a product that a guest saved goes along to signing in and through the emailed link, and only as a product number', () => {
  const kept = new Map(), way = { from: '/shop?category=4', save: 6 };
  assert.deepEqual(wayIn({ pathname: '/register', search: '', state: way }), way);
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  keepWay(way, 0);
  assert.deepEqual(keptWay(1), way);
  keepWay({ chat: true }, 0); // the emailed link leads back to the open conversation also from a page that has no address to keep
  assert.deepEqual(keptWay(1), { chat: true });
  delete globalThis.localStorage;
  // From the assistant, which is open again on the way back. Nothing else than `true` says so.
  assert.deepEqual(wayIn({ pathname: '/register', search: '', state: { from: '/faq', chat: true } }), { from: '/faq', chat: true });
  assert.deepEqual(wayIn({ pathname: '/register', search: '', state: { from: '/faq', chat: 'yes' } }), { from: '/faq' });
  for (const broken of [0, -3, 'x', null, { id: 6 }]) assert.deepEqual(wayIn({ pathname: '/login', search: '', state: { from: '/shop', save: broken } }), { from: '/shop' });
});
test('what a guest wanted waits for the emailed link, which opens a new tab, as long as that link is valid', () => {
  const kept = new Map(), way = { from: '/products/6', add: { product: 6, count: 2 } }, hour = 3_600_000;
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  keepWay(way, 0);
  assert.deepEqual(keptWay(23 * hour), way);
  assert.deepEqual(keptWay(24 * hour), {});
  keepWay(way, 0);
  keepWay({}, 0); // somebody else makes an account here and wanted nothing
  assert.deepEqual(keptWay(hour), {});
  keepWay(way, 0);
  forgetWay();
  assert.deepEqual(keptWay(hour), {});
  for (const broken of ['{', 'null', '7', JSON.stringify({ from: 'https://elsewhere.example', add: { product: -1 }, until: hour })]) { kept.set('damascene.sign-in.kept-way.v1', broken); assert.deepEqual(keptWay(0), {}, broken); }
  delete globalThis.localStorage;
  keepWay(way); // a browser that keeps nothing
  assert.deepEqual(keptWay(), {});
});

test('what the address of a page asks for comes back after signing in', () => {
  for (const place of ['/custom-order?type=wholesale', '/custom-order?product=42,7&quantity=3,1', '/contact?product=42', '/orders/12?rate=store', '/orders/12']) {
    const { pathname, search } = new URL(place, location.origin), way = wayIn({ pathname, search });
    assert.deepEqual(way, { from: place });
    assert.deepEqual(wayIn({ pathname: '/login', search: '', state: way }), way);
  }
});
// #381: the invoice email's button, opened signed out, returns to its order after sign-in.
test('the page that signing in returns to is always one of this site', () => {
  assert.equal(safePlace('/orders/12?next=https://evil.test'), '/orders/12?next=https://evil.test');
  for (const place of ['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', 'orders/12', '', null, 12, {}]) assert.equal(safePlace(place), null, String(place));
  for (const id of ['//evil.test', '/\\evil.test', 'https://evil.test', '%2F%2Fevil.test', '12/../..//evil.test']) {
    const place = safePlace(`/orders/${id}`);
    assert.equal(new URL(place ?? '/', location.origin).origin, location.origin, `${id} became ${place}`);
  }
});

// #390: what Google adds to the address of /login/google leaves it before the page asks the server anything.
const { location: before } = globalThis;
const GOOGLE = '/login/google?state=s&code=c';
/** A browser tab that opens one address after another. */
function tab() {
  const stored = new Map();
  globalThis.sessionStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) };
  return (address) => {
    globalThis.location = new URL(address, before);
    globalThis.history = { state: null, replaceState(state, _title, url) { this.state = state; globalThis.location = new URL(url, globalThis.location); } };
    captureGoogleReturn();
  };
}
afterEach(() => { takeGoogleReturn(); globalThis.location = before; delete globalThis.history; delete globalThis.sessionStorage; });

test('the code and the state leave the address at once, and the page gets them once', () => {
  tab()('/login/google?state=the-state&code=4%2Fthe-code&scope=email&authuser=0&prompt=none');
  assert.equal(location.href, `${before.origin}/login/google`);
  assert.deepEqual(takeGoogleReturn(), { state: 'the-state', code: '4/the-code' });
  assert.equal(takeGoogleReturn(), null);
});
test('a customer who cancels at Google is not a failure of Google', () => {
  const open = tab();
  for (const [address, problem] of [['/login/google?error=access_denied&state=the-state', 'cancelled'], ['/login/google/?error=server_error&state=the-state', 'google_unavailable']]) {
    open(address);
    assert.deepEqual(takeGoogleReturn(), { problem });
    assert.equal(location.search, '');
  }
});
test('a visit without an answer, or to another page, changes nothing', () => {
  const open = tab();
  for (const address of ['/login/google', '/login/google?code=only-a-code', '/login?code=a&state=b', '/search?q=code&code=a&state=b']) {
    open(address);
    assert.equal(takeGoogleReturn(), null, address);
    assert.equal(location.search.includes('code=a'), address.includes('code=a'), address);
  }
});
test('the page the customer wanted waits in this tab and comes back once', () => {
  const open = tab(), way = { from: '/orders/12', add: { product: 6, count: 2 } };
  rememberPageBeforeGoogle(way);
  open(GOOGLE);
  assert.deepEqual(history.state, { usr: way, key: 'default' }); // where React Router keeps the state of a page
  open(GOOGLE);
  assert.deepEqual(history.state.usr, {});
});
test('the conversation with the assistant is open again after Google too', () => {
  const open = tab();
  rememberPageBeforeGoogle({ from: '/faq', chat: true });
  open(GOOGLE);
  assert.deepEqual(history.state.usr, { from: '/faq', chat: true });
});
test('a sign-in that nobody was sent to forgets the page of an earlier one', () => {
  const open = tab();
  rememberPageBeforeGoogle({ from: '/cart' });
  rememberPageBeforeGoogle({});
  open(GOOGLE);
  assert.deepEqual(history.state.usr, {});
});
test('a browser without storage still signs in', () => {
  const open = tab(), refuse = () => { throw new Error('denied'); };
  globalThis.sessionStorage = { getItem: refuse, setItem: refuse, removeItem: refuse };
  rememberPageBeforeGoogle({ from: '/cart' });
  open(GOOGLE);
  assert.deepEqual(takeGoogleReturn(), { state: 's', code: 'c' });
  assert.deepEqual([location.search, history.state.usr], ['', {}]);
});
