import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

type Entry<T> = { data?: T; error?: unknown; busy?: Promise<void> };
const store = new Map<string, Entry<unknown>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

function start<T>(key: string, loader: () => Promise<T>) {
  const now = store.get(key);
  if (now?.busy) return;
  const busy = loader().then((data) => { store.set(key, { data }); }, (error: unknown) => { store.set(key, { data: now?.data, error }); }).then(tell);
  store.set(key, { data: now?.data, busy });
}

/** One answer per key, shared by every part of the page that asks for it. */
export function useLoad<T>(key: string | null, loader: () => Promise<T>) {
  const entry = useSyncExternalStore(subscribe, () => (key ? store.get(key) : undefined)) as Entry<T> | undefined;
  const [load] = useState(() => ({ current: loader }));
  useEffect(() => { load.current = loader; });
  useEffect(() => { if (key && !store.has(key)) { start(key, () => load.current()); tell(); } }, [key, load]);
  const retry = useCallback(() => { if (key) { store.delete(key); start(key, () => load.current()); tell(); } }, [key, load]);
  return { data: entry?.data, failed: Boolean(entry?.error), retry };
}
