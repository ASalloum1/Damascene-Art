import { mine, put, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { repairs, type Repair, type Repairs } from './api';

const WAITS = new Set<Repair['status']>(['queued', 'preparing']);
export const isWaiting = (one: Repair) => WAITS.has(one.status);
const NONE: Repair[] = [];

/** The photos of this customer, the newest first. While one of them is being prepared, News.tsx asks again on every page. */
export function useRepairs() {
  const { data, failed, retry } = useLoad(useSession().user ? mine('repairs') : null, repairs.list, 0), all = data?.repairs ?? NONE;
  // `retry` only when nothing is there: a missed question while waiting is asked again by itself.
  return { state: data ? 'ready' as const : failed ? 'failed' as const : 'loading' as const, all, limits: data?.limits, waiting: all.find(isWaiting), retry };
}

/** The answer of a write goes into the list at once: a new photo first, a known one in its place. */
export function keepRepair(next: Repair) {
  const key = mine('repairs');
  if (key) put<Repairs>(key, (was) => ({ ...was, repairs: was.repairs.some(({ id }) => id === next.id) ? was.repairs.map((one) => (one.id === next.id ? next : one)) : [next, ...was.repairs] }));
}
