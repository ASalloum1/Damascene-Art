import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { freshen, mine } from '../lib/load';
import { connectRealtime } from '../lib/realtime';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { isWaiting, useRepairs } from './useRepairs';
import { NEWS } from './words';

const Live = lazy(() => import('./Live').then((live) => ({ default: live.Live })));

// The photos whose end this customer has not heard of yet. Kept on this device, so that they hear of it once: also after
// a reload or when they come back tomorrow, and only from one window when several are open.
const WAITS = 'damascene.repair.waits.v1:';
let without: number[] = []; // a private window may keep nothing
const waitsOf = (customer: number): number[] => { try { return JSON.parse(localStorage.getItem(WAITS + customer) ?? '[]') as number[]; } catch { return without; } };
const keepWaits = (customer: number, ids: number[]) => { without = ids; try { localStorage.setItem(WAITS + customer, JSON.stringify(ids)); } catch { /* `without` has them */ } };

const onSight = (tell: () => void) => { document.addEventListener('visibilitychange', tell); return () => document.removeEventListener('visibilitychange', tell); };
const inSight = () => !document.hidden;

/** How often the page asks by itself while a photo waits. With the live connection that is only the safety net. */
const ASKS = 4000, ASKS_LIVE = 30_000;

/** On every page: keeps the photos that wait up to date, and tells a customer once that one has come as far as it could. On its own page they see it anyway. */
export function RepairNews() {
  const { lang } = useLang(), say = useToast(), { user } = useSession(), { all, state, waiting } = useRepairs(), { pathname } = useLocation();
  const seen = useSyncExternalStore(onSight, inSight), waits = Boolean(waiting), id = user?.id;
  // The live connection, only while a photo waits: its library is large.
  const channel = id && user.broadcast_channel_key ? `App.Models.User.${id}.${user.broadcast_channel_key}` : null, [joined, setJoined] = useState<string | null>(null), [live, setLive] = useState(false);
  useEffect(() => {
    if (!waits || !id || !channel) return;
    let here = true;
    connectRealtime(id).then(() => { if (here) setJoined(channel); }, (reason: unknown) => console.warn('RepairNews: no live connection, the page asks by itself', reason));
    return () => { here = false; };
  }, [waits, id, channel]);

  const ask = () => { const key = mine('repairs'); if (key) freshen(key); };
  useEffect(() => {
    if (!waits || !seen) return;
    ask(); // what happened while nobody looked
    const timer = setInterval(ask, live ? ASKS_LIVE : ASKS);
    return () => clearInterval(timer);
  }, [waits, seen, live]);

  useEffect(() => {
    if (state !== 'ready' || !seen || !id) return;
    const before = waitsOf(id), going = all.filter(isWaiting).map((one) => one.id);
    if (!before.length && !going.length) return;
    keepWaits(id, going);
    for (const one of all) {
      const text = NEWS[lang][one.status];
      if (before.includes(one.id) && !isWaiting(one) && text && pathname !== `/repair/${one.id}`) say({ text, kind: one.status === 'ready' ? 'done' : 'info', lasts: 0 });
    }
  }, [all, state, seen, id, lang, pathname, say]);
  return waits && channel && joined === channel ? <Suspense fallback={null}><Live channel={channel} onChange={ask} onConnected={setLive} /></Suspense> : null;
}
