import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { customerSession, onCustomerSession } from './customer';

type Entry<T> = { data?: T; error?: unknown; at: number; busy: boolean; loader: () => Promise<T> };
const store = new Map<string, Entry<unknown>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

/** Asks the server. An answer that is already here stays on the page until the new one comes, and stays the same object if nothing in it changed. */
function start<T>(key: string, loader: () => Promise<T>): Promise<void> {
  const before = store.get(key) as Entry<T> | undefined;
  const entry: Entry<T> = { data: before?.data, error: undefined, at: Date.now(), busy: true, loader };
  store.set(key, entry);
  // An answer that comes after a newer question, or after the customer left, is dropped.
  const settle = (result: { data?: T; error?: unknown }) => {
    if (store.get(key) !== entry) return;
    store.set(key, { data: before?.data, error: undefined, at: Date.now(), busy: false, loader, ...result });
    tell();
  };
  return loader().then((data) => settle({ data: JSON.stringify(data) === JSON.stringify(before?.data) ? before?.data : data }), (error: unknown) => settle({ error }));
}

/** Asks again for `name` and for everything kept under it (`name:…`), after the customer changed it. Ends when the answers are here. */
export async function reload(name: string) {
  const asked = [...store].filter(([key]) => key === name || key.startsWith(`${name}:`)).map(([key, { loader }]) => start(key, loader));
  tell();
  await Promise.all(asked);
}
/** Asks again unless the question is already on its way. */
export function freshen(key: string) {
  const entry = store.get(key);
  if (entry && !entry.busy) { void start(key, entry.loader); tell(); }
}

/** Asks again for everything whose last question failed. */
export function retryFailed() {
  const asked = [...store].filter(([, { error, busy }]) => error !== undefined && !busy);
  for (const [key, { loader }] of asked) void start(key, loader);
  if (asked.length) tell();
}

/** Changes an answer that is here without asking, when a write has just returned the new one. False when there was none to change. */
export function put<T>(key: string, change: (data: T) => T) {
  const entry = store.get(key) as Entry<T> | undefined;
  if (entry?.data === undefined) return false;
  store.set(key, { ...entry, data: change(entry.data), error: undefined, busy: false });
  tell();
  return true;
}

/** What belongs to the signed-in customer is kept under their own number, and leaves with them. */
export const mine = (name: string) => { const { user } = customerSession(); return user ? `my:${user.id}:${name}` : null; };
let last: number | null = null;
onCustomerSession(() => {
  const id = customerSession().user?.id ?? null;
  if (id === last) return;
  last = id;
  for (const key of [...store.keys()]) if (key.startsWith('my:')) store.delete(key);
});

/**
 * One answer per key, shared by every part of the page that asks for it. A page opened again shows the answer it has
 * and asks for a new one when that is older than `age` milliseconds. A customer's own things (`mine`) use 0.
 */
export function useLoad<T>(key: string | null, loader: () => Promise<T>, age = 30_000) {
  const entry = useSyncExternalStore(subscribe, () => (key ? store.get(key) : undefined)) as Entry<T> | undefined;
  const load = useRef(loader);
  useEffect(() => { load.current = loader; });
  useEffect(() => {
    if (!key) return;
    const kept = store.get(key);
    if (!kept || (!kept.busy && (kept.error !== undefined || Date.now() - kept.at >= age))) { void start(key, load.current); tell(); }
  }, [key, age]);
  const retry = useCallback(() => { if (key) { void start(key, load.current); tell(); } }, [key]);
  return { data: entry?.data, failed: entry?.error !== undefined, error: entry?.error, busy: entry?.busy ?? true, retry };
}
