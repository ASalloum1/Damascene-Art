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
};
/**
 * The branches on a map, each marked with its number (a button with the branch's name, and `data-open` while it is open). It fills the element around it, which needs a height
 * of its own and carries `data-state`: loading, ready or failed. Looks: @shared/BranchMap.module.css, through the variables named there.
 */
export function BranchMap({ branches, chosen, onChoose, className, waiting }: Props) {
  const { lang } = useLang(), dark = useDark();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  // The shared map tells nobody how far it is: its marks, or its sentence, do.
  const watch = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const look = () => {
      const marks = box.querySelectorAll<HTMLElement>('[data-branch]');
      for (const mark of marks) mark.toggleAttribute('data-open', branches.some(({ id, open }) => open && String(id) === mark.dataset.branch));
      setState(marks.length ? 'ready' : [...box.children].some(({ textContent }) => textContent === BRANCHES[lang].mapFailed) ? 'failed' : 'loading');
    };
    const watcher = new MutationObserver(look);
    watcher.observe(box, { childList: true, subtree: true });
    look();
    const ended = new AbortController(), { signal } = ended;
    for (const kind of ['touchstart', 'touchmove'] as const) box.addEventListener(kind, secondFinger, { capture: true, passive: true, signal });
    box.addEventListener('touchstart', noTilt, { passive: true, signal });
    return () => { watcher.disconnect(); ended.abort(); };
  }, [lang, branches]);
  return (
    <div ref={watch} className={className} data-state={state}>
      {state === 'loading' && waiting}
      <Suspense fallback={null}><Shared key={`${lang}${dark}`} en={lang === 'en'} dark={dark} branches={branches} selected={chosen} onSelect={onChoose} /></Suspense>
    </div>
  );
}
