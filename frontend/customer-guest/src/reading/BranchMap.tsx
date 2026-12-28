import { lazy, Suspense, useCallback, useState, type ComponentType, type ReactNode } from 'react';
import { useLang } from '../lib/lang';
import { useDark } from '../lib/theme';
import type { Branch } from './useBranches';
import { BRANCHES } from './words/branches';

type MapProps = { en: boolean; dark: boolean; branches: Branch[]; selected: number | null; onSelect: (id: number) => void };

const NoMap = ({ en }: { en: boolean }) => <p role="status">{BRANCHES[en ? 'en' : 'ar'].mapFailed}</p>;
// The map's code is heavy, so the page comes first and the map follows.
const Shared = lazy(() => (import('@shared/BranchMap.jsx') as Promise<{ default: ComponentType<MapProps> }>).catch((error: unknown) => {
  console.error('BranchMap: the code of the map did not load', { message: error instanceof Error ? error.message : String(error) });
  return { default: NoMap };
}));

/** One finger on the map scrolls the page, two move the map: the map hears of a touch only from the second finger on. The page's CSS gives the first one to the browser (`touch-action`). */
const secondFinger = (event: TouchEvent) => { if (event.touches.length < 2) event.stopPropagation(); };
/**
 * Two fingers that go up or down together would tilt the map. MapLibre decides that by their first step (TwoFingersTouchPitchHandler), so once it
 * has heard of both it is told of a first step to the side; it moves the map from the fingers' real places afterwards. (Its own `cooperativeGestures`
 * does all this, but that option belongs to the shared map.)
 */
const noTilt = (event: TouchEvent) => {
  if (event.touches.length !== 2) return;
  const touches = [...event.touches].map(({ identifier, target, clientX, clientY }) => ({ identifier, target, clientX: clientX + 4, clientY }));
  event.target?.dispatchEvent(Object.assign(new Event('touchmove', { bubbles: true, cancelable: true }), { touches, targetTouches: touches, changedTouches: touches }));
};

type Props = {
  branches: Branch[]; chosen: number | null; onChoose: (id: number) => void; className?: string;
  /** Shown until the branches are on the map. The map says itself when it cannot be shown. */
  waiting?: ReactNode;
  /** A picture of the map, instead of `waiting`: it stands until the live one is painted, and stays when that one never comes. */
  still?: ReactNode;
};
/**
 * The branches on a map, each marked with its number (a button with the branch's name, and `data-open` while it is open). It fills the element around it, which needs a height
 * of its own and carries `data-state`: loading, ready or failed. Without branches (they are still on their way) only `still` or `waiting` stands in it. Looks: @shared/BranchMap.module.css, through the variables named there.
 */
export function BranchMap({ branches, chosen, onChoose, className, waiting, still }: Props) {
  const { lang } = useLang(), dark = useDark();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), pictured = Boolean(still);
  // The shared map tells nobody how far it is: its marks, or its sentence, do. With the marks it moves nearer to the branches and asks for the smaller streets there. A picture has
  // them already, so it stays until they are here too: that is one more question to the map's service, after the four or so that the map has just waited for.
  const watch = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    let began = performance.now(), settling = 0;
    const look = () => {
      const marks = box.querySelectorAll<HTMLElement>('.maplibregl-map [data-branch]');
      for (const mark of marks) mark.toggleAttribute('data-open', branches.some(({ id, open }) => open && String(id) === mark.dataset.branch));
      if (marks.length) { settling ||= window.setTimeout(() => setState('ready'), pictured ? Math.min(Math.max((performance.now() - began) * 0.8, 1200), 8000) : 0); return; }
      if (settling) { clearTimeout(settling); settling = 0; began = performance.now(); } // another language or theme: it starts again
      setState([...box.children].some(({ textContent }) => textContent === BRANCHES[lang].mapFailed) ? 'failed' : 'loading');
    };
    const watcher = new MutationObserver(look);
    watcher.observe(box, { childList: true, subtree: true });
    look();
    const ended = new AbortController(), { signal } = ended;
    for (const kind of ['touchstart', 'touchmove'] as const) box.addEventListener(kind, secondFinger, { capture: true, passive: true, signal });
    box.addEventListener('touchstart', noTilt, { passive: true, signal });
    return () => { clearTimeout(settling); watcher.disconnect(); ended.abort(); };
  }, [lang, branches, pictured]);
  return (
    <div ref={watch} className={className} data-state={state} data-still={(still && state !== 'ready') || undefined}>
      {still ? state !== 'ready' && still : state === 'loading' && waiting}
      <Suspense fallback={null}>{branches.length > 0 && <Shared key={`${lang}${dark}`} en={lang === 'en'} dark={dark} branches={branches} selected={chosen} onSelect={onChoose} />}</Suspense>
    </div>
  );
}
