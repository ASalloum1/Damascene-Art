import { useEffect } from 'react';
import { freshen, mine, useLoad } from '../lib/load';
import { repairs, type Repair } from './api';

const WAITS = new Set<Repair['status']>(['queued', 'preparing']);
export const isWaiting = (one: Repair) => WAITS.has(one.status);

/** The photos of this customer, the newest first. While one of them is being prepared the answer is asked for again. */
export function useRepairs() {
  const key = mine('repairs'), { data, failed, retry } = useLoad(key, repairs.list, 0), waits = data?.repairs.some(isWaiting) ?? false;
  useEffect(() => {
    if (!waits || !key) return;
    const timer = setInterval(() => { if (!document.hidden) freshen(key); }, 2500);
    return () => clearInterval(timer);
  }, [waits, key]);
  // `retry` only when nothing is there: a missed question while waiting is asked again by itself.
  return { state: data ? 'ready' as const : failed ? 'failed' as const : 'loading' as const, all: data?.repairs ?? [], leftToday: data?.left_today ?? 10, waiting: data?.repairs.find(isWaiting), retry };
}
