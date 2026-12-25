import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { timeOf } from '../lib/date';
import { useLang, type Lang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { calm } from '../lib/near';
import { useTitle } from '../lib/title';
import { BRANCHES } from './words/branches';

type Raw = {
  id: number; name: string; address: string | null; description: string | null; phone: string | null; landline: string | null;
  english_name: string | null; english_address: string | null; english_description: string | null; lat: number; lng: number;
  /** The hours in Damascus, the weekdays off (0 is Sunday), and whether it is open now by the server's clock. */
  opens: string; closes: string; off: number[]; open: boolean;
};
type Line = { text: string; href: string };
/** One end of the working day as a sign on a door says it: 10 صباحاً, 9:30 مساءً. The minutes stand only where there are any. */
export type Hour = { number: string; half: string };
export type Branch = {
  id: number;
  /** From 1, in the server's order. The map marks the branch with the same number. */
  number: number;
  /** In the customer's language; the Arabic one where there is no other. */
  name: string; address: string | null;
  /** How to find the door, in the shop's words. Line breaks count. */
  description: string | null;
  /** Said by the server when the page was opened. */
  open: boolean;
  /** «من 10:00 ص إلى 10:00 م», and the days off or that there are none, both in words. */
  hours: string; days: string;
  opens: Hour; closes: Hour;
  mobile: Line | null; landline: Line | null;
  /** Google Maps with the way there, in a window of its own. */
  directions: string;
  lat: number; lng: number;
};
export type Branches = {
  state: 'loading' | 'failed' | 'ready'; retry: () => void;
  /** Ready and empty: there is none to show. */
  all: Branch[];
  /** The branch in the address (`/branches?branch=5`), null when there is none or it does not exist. */
  chosen: Branch | null;
  /** Puts a branch into the address, without a new step for Back. */
  choose: (id: number) => void;
  /** For what tells about the chosen branch: it comes into sight when a branch is chosen, on the map or by its address. */
  place: RefObject<HTMLElement | null>;
};
/** The address of one branch, for a link from anywhere. */
export const branchAddress = (id: number) => `/branches?branch=${id}`;

const load = () => api<{ branches: Raw[] }>('/customers/branches', { guest: true }).then((answer) => answer.branches);
const clock = (time: string, lang: Lang) => timeOf(`2026-07-01T${time}:00+03:00`, lang); // a summer day: Damascus is three hours ahead then on every device
function sign(time: string, lang: Lang): Hour {
  const [hour, minute] = time.split(':').map(Number), { morning, noon, evening, night } = BRANCHES[lang].halves;
  return { number: `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}`, half: hour === 0 ? night : hour < 12 ? morning : hour === 12 ? noon : evening };
}
const call = (number: string | null): Line | null => (number ? { text: number, href: `tel:${number.replace(/\s/g, '')}` } : null);

function worded(raw: Raw, number: number, lang: Lang): Branch {
  const words = BRANCHES[lang], own = (arabic: string | null, english: string | null) => (lang === 'en' && english) || arabic || null;
  return {
    id: raw.id, number, name: own(raw.name, raw.english_name) ?? '', address: own(raw.address, raw.english_address), description: own(raw.description, raw.english_description), open: raw.open,
    hours: words.fromTo(clock(raw.opens, lang), clock(raw.closes, lang)), days: raw.off.length ? words.daysOff(raw.off.map((day) => words.days[day]).join(words.and)) : words.everyDay,
    opens: sign(raw.opens, lang), closes: sign(raw.closes, lang),
    mobile: call(raw.phone), landline: call(raw.landline), directions: `https://www.google.com/maps/dir/?api=1&destination=${raw.lat}%2C${raw.lng}`, lat: raw.lat, lng: raw.lng,
  };
}

/** The shop's branches, for everybody. Sets the browser's title. */
export function useBranches(): Branches {
  const { lang } = useLang();
  useTitle(BRANCHES[lang].title);
  // Asked for on every visit: the answer says who is open now.
  const { data, failed, retry } = useLoad('branch-directory', load, 0);
  const all = useMemo(() => (data ?? []).map((one, i) => worded(one, i + 1, lang)), [data, lang]);
  const [query, setQuery] = useSearchParams(), asked = Number(query.get('branch'));
  const choose = useCallback((id: number) => setQuery((now) => { now.set('branch', String(id)); return now; }, { replace: true, preventScrollReset: true }), [setQuery]);
  const chosen = all.find(({ id }) => id === asked) ?? null, id = chosen?.id, place = useRef<HTMLElement>(null);
  useEffect(() => {
    if (id === undefined) return;
    const frame = requestAnimationFrame(() => place.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }));
    return () => cancelAnimationFrame(frame);
  }, [id]);
  return { state: data ? 'ready' : failed ? 'failed' : 'loading', retry, all, chosen, choose, place };
}
