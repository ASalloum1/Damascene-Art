// The conversation with the assistant. It lives outside React, so an answer keeps coming while the window is closed.
// The conversation stays in this browser for 7 days or until the customer signs out, under the keys the shop has always used,
// and all open tabs show the same one.
import { useMemo, useSyncExternalStore } from 'react';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { api, toPiece, type Piece } from '../lib/api';
import { ApiError } from '../lib/answer';
import { customerSession, isSignedIn, onCustomerSession } from '../lib/customer';
import { put } from '../lib/load';
import { calm } from '../lib/near';
import type { Order } from '../orders/orders';
import type { Picture } from '../picture/types';

export type Trouble = 'too_long' | 'rate_limited' | 'server' | 'network';
/** A product that an answer showed, and why. Its name and its price are read from the shop each time, so an old conversation never shows an old price. */
export type Shown = { id: number; reason: string };
/** A message to the store's team that is ready to be sent. Nothing sends it but the customer. */
export type ChoiceRow = {
  order_id: number; line_id: number | null; subject: string;
  preview?: Pick<Order, 'order_number' | 'status' | 'delivered_at'> & { name: string; image: string | null };
};
type Choice = { topic: string; ready: string; rows: ChoiceRow[] };
/** An absent selection asks the question. Null is the customer's explicit "None of these". */
export type Prepared = { subject: string; message: string; order: number | null; product?: number; line?: number; choice?: Choice; selected?: number | null };
type Answer = {
  response?: string; session_id?: string; products?: (Parameters<typeof toPiece>[0] & { reason: string })[]; also?: string; asked?: boolean;
  orders?: { id: number }[] | null; sign_in?: boolean; weak?: boolean; person?: { subject: string; message: string; order_id: number | null; product_id: number | null; line_id?: number; choice?: Choice } | null;
  picture?: (Omit<Picture, 'product' | 'made'> & { product: Parameters<typeof toPiece>[0] | null }) | null;
};
/**
 * What an answer brings besides its words. `also`: the answer to another part of the question, under the products. `asked`: it ends in a question, so the next one does not ask again.
 * `orders`: which of the customer's orders it is about; none of them when it is about orders and has none to show, which the next question tells too. `signIn`: it needs them to sign in. `weak`: it did not help.
 */
type Extras = { products?: Shown[]; also?: string; asked?: true; orders?: number[]; signIn?: true; weak?: true; person?: Prepared; picture?: Picture };
/** `owner`: the customer who was signed in when it was said. */
export type Message = { owner?: number; id: string; role: 'user' | 'assistant' | 'system'; content: string; createdAt: number; error: { kind: Trouble; message: string } | null } & Extras;
type State = {
  messages: Message[]; draft: string; offline: boolean;
  /** `down`: a refusal or three attempts in a row reached no assistant (decisions/0025). */
  status: 'idle' | 'sending' | 'writing' | 'error' | 'down';
};

const SESSION = 'damascene.chatbot.session_id', TRANSCRIPT = 'damascene.chatbot.transcript', DRAFT = 'damascene.chatbot.draft', OWNER = 'damascene.chatbot.owner';
const KEPT = 50, KEPT_FOR = 7 * 24 * 60 * 60 * 1000, HISTORY = 20, PATIENCE = 60_000, WRITING = { letter: 12, most: 1500 }, FAILURES = 3;
export const MOST = 500;

/** Stored with a failed answer; the page words the failure itself, in the language it is shown in. */
const STORED: Record<Trouble, string> = {
  too_long: 'الرسالة غير صالحة',
  rate_limited: 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة.',
  server: 'تعذّر الوصول إلى المساعد. أعد المحاولة.',
  network: 'يبدو أنك غير متصل بالإنترنت. أعد المحاولة.',
};

const newId = () => globalThis.crypto?.randomUUID?.() ?? `m-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* the conversation still works, it is only not kept */ } };

/** A saved message may predate product photos. Only an id can go into the contact address. */
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
const validChoice = ({ choice, selected, order, product, line }: Prepared) => {
  if (choice === undefined) return selected === undefined;
  const products = ['damaged', 'wrong', 'missing'].includes(choice?.topic);
  return order === null && product === undefined && line === undefined && typeof choice?.ready === 'string'
    && (products || ['late', 'cancel', 'change', 'refund'].includes(choice.topic))
    && Array.isArray(choice.rows) && choice.rows.length >= 2 && choice.rows.length <= 5
    && choice.rows.every((row) => validId(row?.order_id) && (products ? row.line_id !== null && validId(row.line_id) : row.line_id === null) && typeof row.subject === 'string' && row.preview === undefined)
    && new Set(choice.rows.map((row) => row.line_id ?? row.order_id)).size === choice.rows.length
    && (selected == null || (Number.isInteger(selected) && selected >= 0 && selected < choice.rows.length));
};
const validLetter = (letter: Prepared) => typeof letter?.subject === 'string' && typeof letter.message === 'string'
  && validChoice(letter) && (letter.line === undefined || (letter.order !== null && validId(letter.line)))
  && (letter.order === null || validId(letter.order)) && (letter.product === undefined || (letter.order === null && validId(letter.product)));

function transcript(stored: string | null): Message[] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]'), oldest = Date.now() - KEPT_FOR;
    if (!Array.isArray(list)) return [];
    return (list as (Partial<Message> | null)[]).filter((one): one is Message => typeof one?.id === 'string' && typeof one.role === 'string' && typeof one.content === 'string' && typeof one.createdAt === 'number' && one.createdAt >= oldest && [one.products, one.orders].every((all) => all === undefined || Array.isArray(all)) && (one.also === undefined || typeof one.also === 'string') && (one.person === undefined || validLetter(one.person))).slice(-KEPT);
  } catch { return []; }
}

/** A refusal goes straight to the same contact links as three temporary failures. */
export function failureOf(error: unknown, previous: number, late = false): { kind: Trouble; failures: number; status: 'down' | 'error' } {
  const status = late ? 504 : error instanceof ApiError ? error.status : 0;
  if (status === 422 || status === 429) return { kind: status === 422 ? 'too_long' : 'rate_limited', failures: previous, status: 'error' };
  const refused = status === 503 && error instanceof ApiError && error.code === 'assistant_unavailable';
  const failures = refused ? FAILURES : previous + 1;
  return { kind: status >= 500 ? 'server' : 'network', failures, status: failures >= FAILURES ? 'down' : 'error' };
}

/** Letters as a reader sees them, so an answer that is being written never stops in the middle of one. */
function letters(words: string) {
  try { return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(words), (one) => one.segment); } catch { return Array.from(words); }
}

/** A question whose page was left before its answer came can be sent again. */
const unanswered = (messages: Message[]) => messages.map((one) => (one.role === 'assistant' && !one.content && !one.error ? { ...one, content: STORED.network, error: { kind: 'network' as const, message: STORED.network } } : one));
const typed = () => { try { return sessionStorage.getItem(DRAFT) ?? ''; } catch { return ''; } };

let state: State = { messages: unanswered(transcript(read(TRANSCRIPT))), draft: typed(), offline: !navigator.onLine, status: 'idle' };
let session = read(SESSION) || newId();
write(SESSION, session);

/** The question on its way, or the answer being written: `whole` is what stands there in the end, and everything but its words stands there from the start. */
let current: { id: string; request: AbortController; whole: Pick<Message, 'content' | 'also'> | null; frame: number } | null = null;
const listeners = new Set<() => void>();
let kept: string | null = null, keeping = 0;
function keep() {
  clearTimeout(keeping);
  keeping = 0;
  // An answer is kept whole, also while it is still being written out.
  // The initial preview is for this answer only. Reopening reads the rows from the customer's own orders.
  const now = JSON.stringify(state.messages.slice(-KEPT).map((one) => (current?.whole && one.id === current.id ? { ...one, ...current.whole } : one)), (key, value) => key === 'preview' ? undefined : value);
  if (now === kept) return;
  kept = now;
  write(TRANSCRIPT, now);
}
function change(next: Partial<State>) {
  const moved = next.messages !== undefined && next.messages !== state.messages;
  state = { ...state, ...next };
  // The letters of an answer come one by one; the storage hears about it a few times a second.
  if (moved) { clearTimeout(keeping); keeping = window.setTimeout(keep, 250); }
  listeners.forEach((listener) => listener());
}
const edit = (id: string, fields: Partial<Message>) => change({ messages: state.messages.map((one) => (one.id === id ? { ...one, ...fields } : one)) });

addEventListener('pagehide', () => { if (keeping) keep(); });
addEventListener('online', () => change({ offline: false }));
addEventListener('offline', () => change({ offline: true }));
addEventListener('storage', ({ key, newValue }) => {
  if (key === TRANSCRIPT && (newValue !== kept || current)) {
    const messages = transcript(newValue);
    if (current && !messages.some((one) => one.id === current?.id)) stop();
    if (!messages.length) failures = 0;
    kept = newValue;
    change({ messages, status: current ? state.status : 'idle' });
    clearTimeout(keeping);
    keeping = 0;
  }
  if (key === SESSION && newValue) session = newValue;
  // The other tab may have marked a new owner already. Clear only this tab's draft and mark.
  if (key === OWNER && newValue === null && ownerIn('sessionStorage') !== undefined) startFromKept();
});

let failures = 0;

/** Stops the question, or shows the answer that is being written at once. */
export function stop() {
  const was = current;
  if (!was) return;
  current = null;
  cancelAnimationFrame(was.frame);
  was.request.abort();
  if (!was.whole) change({ messages: state.messages.filter((one) => one.id !== was.id), status: 'idle' });
  else { edit(was.id, was.whole); change({ status: 'idle' }); }
}

/** The shop's list with the products as this answer has them, which is newer than the list. */
function withThese(all: Piece[], these: Piece[]) {
  const newer = new Map(these.filter((one) => one.in_stock).map((one) => [one.id, one]));
  return [...all.map((one) => newer.get(one.id) ?? one), ...these.filter((one) => one.in_stock && !all.some(({ id }) => id === one.id))];
}

function writeOut(mine: NonNullable<typeof current>, answer: string, { also, ...extras }: Extras) {
  const whole = mine.whole = { content: answer, also };
  // The products and the orders stand there from the first letter on: they are what was asked for.
  edit(mine.id, extras);
  const all = letters(answer), each = Math.max(1, Math.min(WRITING.letter, Math.floor(WRITING.most / Math.max(1, all.length)))), start = performance.now();
  const end = () => { current = null; edit(mine.id, whole); change({ status: 'idle' }); };
  if (calm() || !all.length) { end(); return; }
  change({ status: 'writing' });
  const step = () => {
    const past = performance.now() - start, count = Math.floor(past / each) + 1;
    if (count >= all.length || past >= WRITING.most) { end(); return; }
    edit(mine.id, { content: all.slice(0, count).join('') });
    mine.frame = requestAnimationFrame(step);
  };
  mine.frame = requestAnimationFrame(step);
}

/** What may be shown and told: what was said while a customer was signed in is for them only, so when their session has ended here it is hidden. */
export const messagesFor = (messages: Message[], customer: number | undefined) => (messages.some(({ owner }) => owner !== undefined && owner !== customer) ? messages.filter(({ owner }) => owner === undefined || owner === customer) : messages);

/** Whoever is signed in can ask about their own orders. When their session has ended meanwhile, the question is that of a guest. `bodyOf` says what this one may tell. */
async function answerTo(bodyOf: (customer?: number) => unknown, signal: AbortSignal): Promise<Answer> {
  const guest = () => api<Answer>('/chat', { method: 'POST', body: bodyOf(), signal, guest: true });
  const signedIn = await isSignedIn();
  signal.throwIfAborted(); // it was somebody else who asked
  if (!signedIn) return guest();
  try {
    return await api<Answer>('/customers/chat', { method: 'POST', body: bodyOf(customerSession().user?.id), signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return guest();
    throw error;
  }
}

/** The product whose page is open beside the window. */
const productOf = (path: string) => Number(/^\/products\/(\d+)\/*$/.exec(path)?.[1]) || undefined;

/** A question that got no answer stays out as well: the assistant would answer it now. */
const historyFor = (messages: Message[], customer: number | undefined) =>
  messagesFor(messages, customer).filter((one, i, all) => one.role !== 'system' && !one.error && one.content && !all[i + 1]?.error).slice(-HISTORY).map((one) => {
    const { role, products, also, asked, weak, picture, person } = one;
    const { choice, selected } = person ?? {};
    const content = answerText(one);
    const orders = choice && selected !== undefined ? (selected === null ? [] : [choice.rows[selected].order_id]) : one.orders;
    const line = selected != null ? choice?.rows[selected].line_id : person?.line;
    return {
      role, content: also ? `${content}\n\n${also}` : content, products: products?.map(({ id }) => id), asked, orders, line_id: line ?? undefined, weak,
      picture: picture && { ...picture, ready: undefined, made: undefined },
      choice: choice && selected === undefined ? { topic: choice.topic, rows: choice.rows.map(({ order_id, line_id }) => ({ order_id, line_id })) } : undefined,
    };
  });

export const answerText = ({ content, person }: Message) => person?.choice && person.selected !== undefined ? person.choice.ready : content;

export function chooseRow(id: string, selected: number | null | undefined) {
  const person = state.messages.find((one) => one.id === id)?.person;
  if (person?.choice && (selected == null || person.choice.rows[selected])) edit(id, { person: { ...person, selected } });
}

async function ask(words: string) {
  stop();
  const now = Date.now(), before = state.messages, answer: Message = { id: newId(), role: 'assistant', content: '', createdAt: now, error: null, owner: customerSession().user?.id }, question: Message = { ...answer, id: newId(), role: 'user', content: words };
  const mine: NonNullable<typeof current> = { id: answer.id, request: new AbortController(), whole: null, frame: 0 }, extras: Extras = {};
  current = mine;
  change({ messages: [...before, question, answer], status: 'sending' });
  const bodyOf = (owner?: number) => {
    change({ messages: state.messages.map((one) => (one.id === question.id || one.id === answer.id ? { ...one, owner } : one)) });
    return { message: words, session_id: session, conversation_history: historyFor(before, owner), page_product: productOf(location.pathname) };
  };
  let late = false;
  const patience = setTimeout(() => { late = true; mine.request.abort(); }, PATIENCE);
  try {
    const { response, session_id, products, also, asked, orders, sign_in, weak, person, picture } = await answerTo(bodyOf, mine.request.signal);
    if (current !== mine) return;
    failures = 0;
    if (session_id && session_id !== session) { session = session_id; write(SESSION, session); }
    if (products?.length) extras.products = products.map(({ id, reason }) => ({ id, reason: toLatinDigits(reason) }));
    if (picture) extras.picture = { ...picture, product: picture.product?.id ?? null };
    const pieces = [...(products ?? []), ...(picture?.product ? [picture.product] : [])].map(toPiece);
    if (pieces.length) put<Piece[]>('pieces', (all) => withThese(all, pieces));
    if (also) extras.also = also;
    if (asked) extras.asked = true;
    if (orders) extras.orders = orders.map(({ id }) => id);
    if (sign_in) extras.signIn = true;
    if (weak) extras.weak = true;
    if (person) extras.person = { subject: person.subject, message: person.message, order: person.order_id, product: person.product_id ?? undefined, line: person.line_id, choice: person.choice };
    writeOut(mine, response ?? '', extras);
  } catch (error) {
    if (current !== mine) return; // stopped by the customer
    current = null;
    const failure = failureOf(error, failures, late);
    const { kind } = failure;
    failures = failure.failures;
    edit(mine.id, { role: kind === 'too_long' ? 'system' : 'assistant', content: STORED[kind], error: { kind, message: STORED[kind] } });
    change({ status: failure.status });
  } finally {
    clearTimeout(patience);
  }
}

/** What the customer chose or typed on the card of a picture, which the next question tells the assistant, and the finished picture. */
export const setPicture = (id: string, fields: Partial<Picture>) => change({ messages: state.messages.map((one) => (one.id === id && one.picture ? { ...one, picture: { ...one.picture, ...fields } } : one)) });

/** What is typed stays in this tab, also when the page is loaded again. */
export function setDraft(draft: string) {
  try { if (draft) sessionStorage.setItem(DRAFT, draft); else sessionStorage.removeItem(DRAFT); } catch { /* it stays as long as the page */ }
  change({ draft });
}

/** Begins a question for the customer, unless something is typed already. What comes back takes it away again if nothing was added to it. */
export function beginDraft(words: string) {
  if (state.draft) return undefined;
  setDraft(words);
  return () => { if (state.draft === words) setDraft(''); };
}

/** Sends the draft, or one of the suggested questions. */
export function send(suggested?: string) {
  const words = (suggested ?? state.draft).trim();
  if (!words || words.length > MOST || state.offline) return;
  if (suggested === undefined) setDraft('');
  void ask(words);
}

/** Sends a message again that got no answer: it leaves its place with the failure and goes to the end. */
export function resend(id: string) {
  const { messages, offline } = state, at = messages.findIndex((one) => one.id === id), asked = messages[at];
  if (asked?.role !== 'user' || !messages[at + 1]?.error || offline) return;
  change({ messages: [...messages.slice(0, at), ...messages.slice(at + 2)] });
  void ask(asked.content);
}

/** Whether signing in was all that an answer needed. A prepared message and the card of a picture stand there already, and go on by themselves. */
export const canAskAgain = ({ signIn, person, picture }: Pick<Message, 'signIn' | 'person' | 'picture'>) => Boolean(signIn && !person && !picture);

/** After signing in: asks the last question once more, when its answer was that the customer has to sign in first. The new answer comes in its place. */
export function askAgain(id: string) {
  const [question, answer] = messagesFor(state.messages, customerSession().user?.id).slice(-2), stored = read(TRANSCRIPT);
  if (answer?.id !== id || !canAskAgain(answer) || question?.role !== 'user' || state.offline) return;
  if (stored !== null && !transcript(stored).some((one) => one.id === id)) return; // pressed in another tab already, and every question costs
  change({ messages: state.messages.filter((one) => one !== question && one !== answer) });
  void ask(question.content);
  keep(); // the other tabs hear of it now
}

export function clear() {
  stop();
  failures = 0;
  session = newId();
  write(SESSION, session);
  change({ messages: [], status: 'idle' });
}

/** Signing out: whoever uses this browser next finds nothing of the conversation, in any tab. */
export function forget() {
  setDraft('');
  clear();
  keep();
  isOf(undefined);
}

/** Written down for every tab, and for this one, whose typed words the others do not know. */
function isOf(customer: number | undefined) {
  for (const place of ['localStorage', 'sessionStorage'] as const) {
    try { if (customer === undefined) window[place].removeItem(OWNER); else window[place].setItem(OWNER, String(customer)); } catch { /* then nothing else is kept either */ }
  }
}
const ownerIn = (place: 'localStorage' | 'sessionStorage') => { try { return Number(window[place].getItem(OWNER)) || undefined; } catch { return undefined; } };

/**
 * The conversation is of whoever was signed in last, also after their session has ended: what is asked then can still be theirs. When somebody
 * else signs in, all of it is gone, with what was typed and not sent, and a question on its way is stopped. What a guest said is of whoever signs in next.
 */
function belongs() {
  const { user, status } = customerSession(), kept = ownerIn('localStorage'), here = ownerIn('sessionStorage');
  if (status !== 'ready') return;
  if (!user) { if (kept === undefined && here !== undefined) startFromKept(); return; } // signed out in another tab
  if (kept !== undefined && kept !== user.id) forget();
  else if (here !== undefined && here !== user.id) startFromKept(); // another tab has cleared it already
  if (kept !== user.id || here !== user.id) isOf(user.id);
}
function startFromKept() {
  cancelAnimationFrame(current?.frame ?? 0);
  current?.request.abort();
  current = null;
  failures = 0;
  try { sessionStorage.removeItem(OWNER); } catch { /* storage is unavailable */ }
  setDraft('');
  change({ messages: transcript(read(TRANSCRIPT)), status: 'idle' });
}
belongs();
onCustomerSession(belongs);

const listen = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useChat() {
  const now = useSyncExternalStore(listen, () => state), customer = useSyncExternalStore(onCustomerSession, () => customerSession().user?.id);
  return useMemo(() => ({ ...now, messages: messagesFor(now.messages, customer) }), [now, customer]);
}
