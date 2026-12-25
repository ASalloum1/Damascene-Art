import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import type { Repair } from './api';
import { isWaiting, useRepairs } from './useRepairs';
import { NEWS } from './words';

/** On every page: tells a customer once that their photo has come as far as it could. On its own page they see it anyway. */
export function RepairNews() {
  const { lang } = useLang(), say = useToast(), { all, state } = useRepairs(), { pathname } = useLocation(), known = useRef<Map<number, Repair['status']> | null>(null);
  useEffect(() => {
    if (state !== 'ready') return;
    const before = known.current;
    known.current = new Map(all.map((one) => [one.id, one.status]));
    for (const one of all) {
      const was = before?.get(one.id), text = NEWS[lang][one.status];
      if (was && isWaiting({ ...one, status: was }) && text && pathname !== `/repair/${one.id}`) say({ text, kind: one.status === 'ready' ? 'done' : 'info', lasts: 0 });
    }
  }, [all, state, lang, pathname, say]);
  return null;
}
