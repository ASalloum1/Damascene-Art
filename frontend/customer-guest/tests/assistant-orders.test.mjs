import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { close, load } from './load.mjs';
import { assistantBrowser } from './support/assistantBrowser.mjs';

// Questions about the customer's own orders (#199): who is signed in is asked at another address, and what an answer said
// about their orders is for them only, also on a computer that somebody else uses after them.
assistantBrowser();
globalThis.location ??= new URL('https://shop.test/');
const heard = {};
// Keep dispatching to this tab after the simultaneous-press test loads a second copy of chat.ts.
globalThis.addEventListener = (name, listener) => { heard[name] ??= listener; };

const ORDER = { id: 31, order_number: 'ORD-20261226-0031', status: 'shipped', placed_at: '2026-12-26T08:00:00Z' };
const SAID = { response: 'طلبك في الطريق إليك.', session_id: 's', products: [], orders: [ORDER], also: '', asked: false, weak: false, sign_in: false, person: null };
let answer = SAID, expired = false, slow = false, me = null;
const calls = [];
globalThis.fetch = async (address, options = {}) => {
  const { pathname } = new URL(String(address), 'https://shop.test');
  options.signal?.throwIfAborted();
  if (pathname === '/api/customers/me' && me) return Response.json({ data: { user: me } });
  if (!pathname.endsWith('/chat')) return Response.json({}, { status: expired ? 401 : 404 });
  calls.push({ pathname, ...JSON.parse(options.body) });
  if (slow) await new Promise((_, stopped) => options.signal.addEventListener('abort', () => stopped(options.signal.reason)));
  return expired && pathname === '/api/customers/chat' ? Response.json({}, { status: 401 }) : Response.json(answer);
};
after(close);
const { send, setDraft, clear, forget, askAgain, canAskAgain, messagesFor, chooseRow } = await load('assistant/chat.ts');
const { checkCustomerSession, confirmCustomer, clearCustomer } = await load('lib/customer.ts');
const kept = () => JSON.parse(globalThis.localStorage.getItem('damascene.chatbot.transcript') ?? '[]');
const ask = async (words) => {
  const before = calls.length;
  send(words);
  for (let i = 0; i < 100 && !(calls.length > before && kept().at(-1)?.role === 'assistant' && kept().at(-1).content && kept().at(-2)?.content === words); i++) await wait(20);
  return kept().at(-1);
};

beforeEach(() => { forget(); /* it empties the storage at once */ calls.length = 0; expired = slow = false; me = null; answer = SAID; });

test('a guest asks at the public address, and a signed-in customer at their own', async () => {
  clearCustomer();
  await ask('مرحبا');
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await ask('وين صار طلبي؟');

  assert.deepEqual(calls.map(({ pathname }) => pathname), ['/api/chat', '/api/customers/chat']);
});

test('the conversation keeps which orders were meant, and says so with the next question', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  const said = await ask('وين صار طلبي؟');
  assert.deepEqual([said.orders, said.owner], [[31], 5]);
  assert.doesNotMatch(JSON.stringify(kept()), /ORD-|shipped/);

  await ask('ولإيمت فيني رجّعه؟');
  assert.deepEqual(calls[1].conversation_history, [{ role: 'user', content: 'وين صار طلبي؟' }, { role: 'assistant', content: 'طلبك في الطريق إليك.', orders: [31] }]);
});

test('an answer about orders without one to show says so too, and an answer about something else does not', async () => {
  clearCustomer();
  answer = { ...SAID, response: 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.', orders: [], sign_in: true };
  await ask('وين صار طلبي رقم 31؟');
  answer = { ...SAID, response: 'أهلاً بك.', orders: null };
  await ask('شكراً');
  await ask('بدي هدية');
  assert.deepEqual(calls.at(-1).conversation_history.map(({ orders }) => orders), [undefined, [], undefined, undefined]);
});

test('what a customer said and heard is neither shown nor told to somebody else', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await ask('وين صار طلبي؟');

  assert.deepEqual(messagesFor(kept(), 5).map(({ content }) => content), ['وين صار طلبي؟', 'طلبك في الطريق إليك.']);
  // An ordinary answer may repeat what stood in the one before.
  answer = { ...SAID, response: 'نعم، طلبك في الطريق.', orders: null };
  await ask('يعني طلع؟');
  for (const other of [undefined, 6]) assert.deepEqual(messagesFor(kept(), other), []);
  confirmCustomer({ id: 6, first_name: 'Sami', last_name: 'Ali' });
  await ask('مرحبا');
  assert.deepEqual(calls[2].conversation_history, []);
});

test('what a guest said goes on after they signed in', async () => {
  clearCustomer();
  await ask('مرحبا');
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await ask('وين صار طلبي؟');

  assert.deepEqual(calls[1].conversation_history.map(({ content }) => content), ['مرحبا', 'طلبك في الطريق إليك.']);
  assert.deepEqual(messagesFor(kept(), 5).map(({ content }) => content), ['مرحبا', 'طلبك في الطريق إليك.', 'وين صار طلبي؟', 'طلبك في الطريق إليك.']);
});

test('when the session has ended meanwhile, the question is asked as a guest', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await ask('شو بطلبي؟');
  calls.length = 0;
  expired = true;
  answer = { ...SAID, response: 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.', orders: [], sign_in: true };
  const said = await ask('وين صار طلبي؟');

  assert.deepEqual(calls.map(({ pathname }) => pathname), ['/api/customers/chat', '/api/chat']);
  assert.deepEqual([said.signIn, said.owner], [true, undefined]);
  // The address for guests hears nothing of the orders.
  assert.deepEqual(calls[1].conversation_history, []);
  assert.deepEqual(messagesFor(kept(), undefined).map(({ content }) => content), ['وين صار طلبي؟', 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.']);
});

const asGuest = async (words) => {
  answer = { ...SAID, response: 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.', orders: [], sign_in: true };
  const { id } = await ask(words);
  answer = SAID;
  return id;
};
const said = () => kept().map(({ content }) => content);

test('after signing in, one press asks the question once more, and the answer takes the place of the one before', async () => {
  clearCustomer();
  await ask('مرحبا');
  const id = await asGuest('وين صار طلبي؟');
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await wait(300);
  assert.equal(calls.length, 2, 'signing in asks nothing by itself');

  askAgain(id);
  askAgain(id);
  for (let i = 0; i < 100 && said().at(-1) !== SAID.response; i++) await wait(20);
  assert.deepEqual(calls.slice(2).map(({ pathname, message }) => [pathname, message]), [['/api/customers/chat', 'وين صار طلبي؟']]);
  assert.deepEqual(calls[2].conversation_history.map(({ content }) => content), ['مرحبا', SAID.response]);
  assert.deepEqual(said(), ['مرحبا', SAID.response, 'وين صار طلبي؟', SAID.response]);
});

test('a second tab shows the question of the first one, asks nothing by itself, and can ask it again', async () => {
  clearCustomer();
  await asGuest('وين صار طلبي؟');
  const words = globalThis.localStorage.getItem('damascene.chatbot.transcript');
  forget();
  calls.length = 0;

  globalThis.localStorage.setItem('damascene.chatbot.transcript', words);
  heard.storage({ key: 'damascene.chatbot.transcript', newValue: words });
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await wait(300);
  assert.deepEqual(calls, []);
  askAgain(JSON.parse(words)[1].id);
  await wait(50);
  assert.equal(calls.length, 1);
});

test('a card for a picture that only waited for signing in is not asked for again', async () => {
  clearCustomer();
  answer = { ...SAID, orders: null, sign_in: true, picture: { kind: 'room', product: null, text: '', hand: null, craft: null, wish: '', ready: false } };
  const { id } = await ask('كيف بتطلع بغرفتي؟');
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  calls.length = 0;
  assert.equal(canAskAgain(kept().at(-1)), false);
  askAgain(id);
  await wait(50);
  assert.deepEqual(calls, []);
});

test('after a newer question, a cleared conversation or signing out there is nothing to ask again', async () => {
  for (const next of [() => ask('شكراً'), clear, forget]) {
    clearCustomer();
    forget();
    const id = await asGuest('وين صار طلبي؟');
    confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
    await next();
    calls.length = 0;
    askAgain(id);
    await wait(50);
    assert.deepEqual(calls, []);
  }
});

const RAMA = { id: 5, first_name: 'Rama', last_name: 'Ali' }, SAMI = { id: 6, first_name: 'Sami', last_name: 'Ali' };

const rows = [11, 12].map((line_id) => ({ order_id: 31, line_id, subject: 'Broken: Box ' + line_id }));
const choice = { topic: 'damaged', ready: 'Ready', rows };
test('only the offered ids travel with a reply and pressing a row stays local', async () => {
  confirmCustomer(RAMA);
  answer = { ...SAID, orders: [], response: 'Which?', person: { message: 'Broken!', subject: 'Broken', order_id: null, choice } };
  const first = await ask('Broken!');
  assert.deepEqual(first.person.choice, choice);
  await ask('the second one');
  assert.deepEqual(calls[1].conversation_history[1].choice, { topic: 'damaged', rows: rows.map(({ order_id, line_id }) => ({ order_id, line_id })) });
  chooseRow(first.id, 1);
  await wait(300);
  assert.equal(kept()[1].person.selected, 1);
  assert.equal(calls.length, 2);
  await ask('Thanks');
  assert.deepEqual(calls[2].conversation_history[1], { role: 'assistant', content: 'Ready', orders: [31], line_id: 12 });
});

test('a damaged stored choice cannot address an order or stop the next question', async () => {
  confirmCustomer(RAMA);
  const person = { message: 'Broken!', subject: 'Broken', order: null, choice };
  const bad = [{ ...person, selected: 3 }, { ...person, choice: { ...choice, rows: [null, ...rows] } }, { ...person, choice: { ...choice, rows: [{ order_id: '31&product=3' }, ...rows] } },
    { ...person, choice: { ...choice, topic: 'refund' } }, { ...person, choice: { ...choice, rows: [rows[0], rows[0]] } }];
  heard.storage({ key: 'damascene.chatbot.transcript', newValue: JSON.stringify(bad.map((item, i) => ({ id: String(i), content: 'Which?', role: 'assistant', createdAt: Date.now(), person: item }))) });
  await ask('Hello');
  assert.deepEqual(calls[0].conversation_history, []);
});
const drafted = () => globalThis.sessionStorage.getItem('damascene.chatbot.draft');

test('when somebody else signs in, the conversation of the one before is gone, and all that was typed', async () => {
  // Rama asks as a customer or not at all, the session ends, and the browser is left with the question of a guest and a half-typed one.
  for (const before of [() => ask('شو بطلبي؟'), () => {}, async () => { for (let i = 0; i < 51; i++) await ask(`سؤال ${i}`); }]) {
    confirmCustomer(RAMA);
    await before();
    expired = true;
    await asGuest('وين صار طلبي رقم 31؟');
    expired = false;
    clearCustomer();
    setDraft('وكمان بدي');
    assert.deepEqual(messagesFor(kept(), undefined).map(({ content }) => content), ['وين صار طلبي رقم 31؟', 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.']);

    confirmCustomer(SAMI);
    assert.deepEqual([kept(), drafted()], [[], null]);
    calls.length = 0;
    await ask('مرحبا');
    assert.deepEqual([calls.length, calls[0].conversation_history], [1, []]);
    forget();
  }
});

test('the customer who signs in again finds all of it, with what was typed', async () => {
  confirmCustomer(RAMA);
  await ask('شو بطلبي؟');
  clearCustomer();
  await asGuest('وين صار طلبي؟');
  setDraft('وكمان بدي');
  confirmCustomer(RAMA);

  assert.deepEqual([messagesFor(kept(), 5).length, drafted()], [4, 'وكمان بدي']);
});

test('a question on its way is stopped when somebody else turns out to be signed in', async () => {
  confirmCustomer(RAMA);
  slow = true;
  send('وين صار طلبي؟');
  await wait(50);
  assert.equal(calls.length, 1);
  confirmCustomer(SAMI);
  await wait(300);
  assert.deepEqual([calls.length, kept()], [1, []]);

  // The page only learns it from the check before the question.
  forget();
  confirmCustomer(RAMA);
  calls.length = 0;
  me = SAMI;
  void checkCustomerSession();
  send('وين صار طلبي؟');
  await wait(300);
  assert.deepEqual([calls, kept()], [[], []]);
});

test('two tabs that are pressed at the same moment ask once', async () => {
  clearCustomer();
  const id = await asGuest('وين صار طلبي؟'), other = await load('assistant/chat.ts?tab=2');
  assert.notEqual(other.askAgain, askAgain);
  confirmCustomer(RAMA);
  calls.length = 0;
  askAgain(id);
  other.askAgain(id);
  await wait(50);
  assert.equal(calls.length, 1);
  await wait(300);
});

test('another tab that hears late of the new customer shows nothing of the one before', async () => {
  confirmCustomer(RAMA);
  await ask('شو بطلبي؟');
  setDraft('وكمان بدي');
  // The other tab has emptied the storage already and written its own first question.
  globalThis.localStorage.setItem('damascene.chatbot.owner', '6');
  globalThis.localStorage.setItem('damascene.chatbot.transcript', JSON.stringify([{ id: 'a', role: 'user', content: 'مرحبا', createdAt: Date.now(), owner: 6 }]));
  confirmCustomer(SAMI);
  calls.length = 0;
  await ask('شو عندكم؟');

  assert.deepEqual([calls[0].conversation_history.map(({ content }) => content), drafted()], [['مرحبا'], null]);
});

test('a late storage event from signing out cannot erase the next customer’s owner mark', () => {
  confirmCustomer(RAMA);
  setDraft('وكمان بدي');
  globalThis.localStorage.setItem('damascene.chatbot.owner', String(SAMI.id));
  heard.storage({ key: 'damascene.chatbot.owner', newValue: null });
  assert.equal(drafted(), null);
  assert.equal(globalThis.localStorage.getItem('damascene.chatbot.owner'), String(SAMI.id));
});

test('signing out in another tab takes away what is half typed here, and stops the question on its way', async () => {
  confirmCustomer(RAMA);
  slow = true;
  send('وين صار طلبي؟');
  setDraft('وكمان بدي');
  await wait(50);
  // What the other tab does when Rama signs out there. This one hears of it from the server.
  globalThis.localStorage.setItem('damascene.chatbot.transcript', '[]');
  globalThis.localStorage.removeItem('damascene.chatbot.owner');
  clearCustomer();
  await wait(300);

  assert.deepEqual([calls.length, kept(), drafted()], [1, [], null]);
  confirmCustomer(SAMI);
  assert.equal(drafted(), null);
});

test('it is gone the moment the other tab signs out, also when no server can be asked', async () => {
  confirmCustomer(RAMA);
  slow = true;
  send('وين صار طلبي؟');
  setDraft('وكمان بدي');
  await wait(50);
  globalThis.localStorage.setItem('damascene.chatbot.transcript', '[]');
  globalThis.localStorage.removeItem('damascene.chatbot.owner');
  heard.storage({ key: 'damascene.chatbot.owner', newValue: null });
  assert.equal(drafted(), null);
  await wait(300);
  assert.deepEqual([calls.length, kept()], [1, []]);
});

test('signing in again elsewhere, or as a guest, takes nothing away here', async () => {
  confirmCustomer(RAMA);
  setDraft('وكمان بدي');
  heard.storage({ key: 'damascene.chatbot.owner', newValue: '5' });
  assert.equal(drafted(), 'وكمان بدي');
  forget();
  clearCustomer();
  setDraft('كلام ضيف');
  heard.storage({ key: 'damascene.chatbot.owner', newValue: '5' });
  assert.equal(drafted(), 'كلام ضيف');
});

test('a prepared message keeps the product id from the shop', async () => {
  answer = { ...SAID, orders: null, person: { subject: 'Tray', message: 'How big?', order_id: null, product_id: 47 } };
  assert.deepEqual((await ask('How big?')).person, { subject: 'Tray', message: 'How big?', order: null, product: 47 });
});

test('a saved letter without a product still opens, and invalid product ids cannot reach the contact address', async () => {
  clearCustomer();
  const person = { subject: 'Tray', message: 'How big?', order: null };
  const old = { id: 'old', role: 'assistant', content: 'Ready', createdAt: Date.now(), error: null, person };
  const invalid = [0, -1, 1.5, '47&order=3'].map((product, i) => ({ ...old, id: String(i), content: 'Bad', person: { ...person, product } }));
  heard.storage({ key: 'damascene.chatbot.transcript', newValue: JSON.stringify([old, ...invalid]) });
  await ask('Hello');
  assert.deepEqual(kept().slice(0, -2), [old]);
});

test('a message to the team that is ready is kept, and an answer that did not help is marked', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  answer = { ...SAID, response: 'يؤسفني ذلك.', orders: [], weak: true, person: { subject: 'منتج وصل متضرراً', message: 'وصلتني العلبة مكسورة.', order_id: 31 } };
  const said = await ask('وصلتني العلبة مكسورة');
  assert.deepEqual([said.person, said.owner], [{ subject: 'منتج وصل متضرراً', message: 'وصلتني العلبة مكسورة.', order: 31 }, 5]);

  await ask('شكراً');
  assert.equal(calls[1].conversation_history[1].weak, true);
});
