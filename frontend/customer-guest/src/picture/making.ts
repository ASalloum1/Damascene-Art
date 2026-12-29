import { useEffect, useSyncExternalStore } from 'react';
import { ApiError } from '../lib/answer';
import { api } from '../lib/api';
import { customerSession, onCustomerSession } from '../lib/customer';
import { freshen, mine, put, reload, useLoad } from '../lib/load';
import { dayFull, lastScenes, makeScene, picturesOf, type LastScenes } from '../room/scenes';
import type { Asked, Made } from './types';

// The pictures that the custom order and the assistant ask for. A picture is paid for and takes half a minute, so its making
// belongs to no component: another page, a closed window or a reload loses nothing, and one is made at a time.

/** A picture to be made: a product as the customer wishes it, or with `place` in the customer's own room. */
export type Order = { product: number; asked: Asked; place?: File };
/** The one that is being made. `before`: the newest picture of its kind there was, null until that is known; nothing is sent before. `lost`: nobody waits for its answer any more, so the list of the last pictures is asked. */
type Going = { by: string; product: number; asked: Asked; inRoom: boolean; since: number; before: number | null; lost: boolean };
/** `sent`: the server may have got the request. */
type Failure = { error: unknown; sent: boolean };
type State = { going: Going | null; made: Record<string, Made>; failed: Record<string, Failure> };

const NONE: State = { going: null, made: {}, failed: {} };
/** The server may take this long for one picture. */
const LONGEST = 180_000;
const ASK_AGAIN = 5_000;
const KEPT = 'damascene.picture.v1.';

let state = NONE, owner: number | null = null, timer: ReturnType<typeof setInterval> | undefined;
/** The photo of the place, in this page's memory only: the next picture of a room can use it again. */
let place: File | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

function change(fields: Partial<State>) {
  state = { ...state, ...fields };
  const { going, made } = state;
  if (!going) clearInterval(timer);
  try { if (going || Object.keys(made).length) sessionStorage.setItem(`${KEPT}${owner}`, JSON.stringify({ going, made })); else sessionStorage.removeItem(`${KEPT}${owner}`); } catch { /* without storage only a reload loses it */ }
  listeners.forEach((listener) => listener());
}
const without = <T>(all: Record<string, T>, by: string) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== by));

/** The last pictures of this kind and product, the newest first. */
const last = ({ inRoom, product }: Pick<Going, 'inRoom' | 'product'>) => picturesOf(`?purpose=${inRoom ? 'scene' : 'wish'}&product=${product}`);
const isStill = (going: Going) => state.going?.since === going.since && state.going.by === going.by;
const finish = ({ by, product, asked }: Going, { id, address }: { id: number; address: string }) => change({ going: null, made: { ...state.made, [by]: { id, address, product, asked } } });
const fail = ({ by }: Going, error: unknown, sent = true) => change({ going: null, failed: { ...state.failed, [by]: { error, sent } } });

/** Asks the list for a picture whose answer was lost, until it is there or cannot come any more. */
async function look() {
  const going = state.going;
  if (!going) return;
  const over = Date.now() - going.since > LONGEST;
  const newest = await last(going).then(({ all }) => all.find((scene) => scene.prompt === going.asked.wish.trim()), () => null);
  if (!isStill(going)) return;
  if (newest && newest.id > going.before!) { finish(going, newest); void counted(); }
  else if (over) fail(going, new Error('The picture did not come.'));
}
function lookUntilThere() {
  clearInterval(timer);
  timer = setInterval(() => void look(), ASK_AGAIN);
}
/** The pictures that are left today have changed. */
const counted = async () => { const key = mine('scenes'); if (key) await reload(key); };

async function makeWish({ product, asked: { text, hand, craft, wish } }: Order) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ source_type: 'catalog', source_product_id: String(product), prompt: wish, text, hand, craft })) if (value) form.append(name, value);
  const { id, image_url } = await api<{ id: number; image_url: string }>('/customers/scene/customer-edit', { method: 'POST', form });
  const { pathname, search } = new URL(image_url, location.origin);
  return { id, address: `${pathname}${search}` };
}

/** Has a picture made for `by`: a name for who shows it. Does nothing while another one is made. */
export async function make(by: string, order: Order) {
  if (state.going || owner === null) return;
  const { product, asked } = order, now: Going = { by, product, asked, inRoom: order.place !== undefined, since: Date.now(), before: null, lost: false };
  place = order.place ?? place;
  change({ going: now, failed: without(state.failed, by) });
  let sent = false;
  try {
    const { all, full } = await last(now);
    if (!isStill(now)) return;
    if (full) throw new ApiError(429, 'rate_limited', 'The pictures of the day are used up.', { allowance: { daily_limit: full.limit, remaining: 0, resets_at: new Date(Date.now() + full.minutes * 60_000).toISOString() } });
    change({ going: { ...now, before: all[0]?.id ?? 0 } });
    sent = true;
    const picture = await (order.place ? makeScene({ id: product }, order.place, asked.wish) : makeWish(order));
    if (isStill(now)) finish(now, picture);
  } catch (error) {
    if (!isStill(now)) return;
    if (!(error instanceof ApiError && error.code === 'scene.down')) console.error('picture.make: no picture came', { product, inRoom: now.inRoom }, error);
    // The server can finish after a disconnect. Only a saved picture counts.
    if (sent && (error instanceof TypeError || (error instanceof ApiError && error.code === 'scene.in_progress'))) { change({ going: { ...state.going!, lost: true } }); lookUntilThere(); return; }
    fail(now, error, sent);
    const over = dayFull(error), key = mine('scenes');
    if (over && key && put<LastScenes>(key, (kept) => ({ ...kept, full: over, left: 0 }))) return;
  }
  void counted();
}

/** Whoever shows the picture has it now, or needs it no more. */
export function letGo(by: string) {
  if (state.going?.by !== by && !(by in state.made) && !(by in state.failed)) return;
  change({ going: state.going?.by === by ? null : state.going, made: without(state.made, by), failed: without(state.failed, by) });
}
export const lastPlace = () => place;

/** The picture for `by`. `elsewhere`: another one is being made, and this one has to wait. */
export const pictureOf = (by: string, { going, made, failed } = state) => ({ going: going?.by === by ? going : null, elsewhere: going !== null && going.by !== by, made: made[by] ?? null, failed: failed[by] ?? null });
export const usePicture = (by: string) => pictureOf(by, useSyncExternalStore(subscribe, () => state));
/** How many pictures are left today, for a signed-in customer. `full`: none, and when the next one is possible. */
export function useAllowance(wanted = true) {
  const key = wanted ? mine('scenes') : null, { data } = useLoad(key, lastScenes, 0), over = Boolean(data?.full);
  // The time that is left is said in minutes, and one day it is over.
  useEffect(() => {
    if (!over || !key) return;
    const timer = setInterval(() => freshen(key), 60_000);
    return () => clearInterval(timer);
  }, [over, key]);
  return { left: data?.left ?? null, full: data?.full ?? null };
}

function meet() {
  const customer = customerSession().user?.id ?? null;
  if (customer === owner) return;
  owner = customer;
  place = null;
  clearInterval(timer);
  let kept: Partial<State> | null = null;
  try { kept = JSON.parse(sessionStorage.getItem(`${KEPT}${owner}`) ?? 'null') as Partial<State> | null; } catch { /* not ours: as if nothing was kept */ }
  state = { ...NONE, made: kept?.made ?? {}, going: kept?.going && kept.going.before !== null ? { ...kept.going, lost: true } : null };
  listeners.forEach((listener) => listener());
  if (state.going) { lookUntilThere(); void look(); }
}
onCustomerSession(meet);
meet();
