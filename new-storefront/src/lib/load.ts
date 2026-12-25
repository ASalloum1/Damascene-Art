import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

type Entry<T> = { data?: T; error?: unknown; busy?: Promise<void>; loader: () => Promise<T> };
const store = new Map<string, Entry<unknown>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

/** Asks the server. An answer that is already here stays on the page until the new one comes. */
function start<T>(key: string, loader: () => Promise<T>) {
  const now = store.get(key);
  const busy = loader().then((data) => { store.set(key, { data, loader }); }, (error: unknown) => { store.set(key, { data: now?.data, error, loader }); }).then(tell);
  store.set(key, { data: now?.data, busy, loader });
}

/** Asks again for `name` and for everything kept under it (`name:…`), after the customer changed it. */
export function reload(name: string) {
  for (const [key, { loader }] of [...store]) if (key === name || key.startsWith(`${name}:`)) start(key, loader);
  tell();
}

/** One answer per key, shared by every part of the page that asks for it. */
export function useLoad<T>(key: string | null, loader: () => Promise<T>) {
  const entry = useSyncExternalStore(subscribe, () => (key ? store.get(key) : undefined)) as Entry<T> | undefined;
  const load = useRef(loader);
  useEffect(() => { load.current = loader; });
  useEffect(() => { if (key && !store.has(key)) { start(key, load.current); tell(); } }, [key]);
  const retry = useCallback(() => { if (key) { start(key, load.current); tell(); } }, [key]);
  return { data: entry?.data, failed: Boolean(entry?.error), retry };
}
