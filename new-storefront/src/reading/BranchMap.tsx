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

type Props = {
  branches: Branch[]; chosen: number | null; onChoose: (id: number) => void; className?: string;
  /** Shown until the branches are on the map. The map says itself when it cannot be shown. */
  waiting?: ReactNode;
};
/**
 * The branches on a map, each marked with its number (a button with the branch's name). It fills the element around it, which needs a height
 * of its own and carries `data-state`: loading, ready or failed. Looks: @shared/BranchMap.module.css, through the variables named there.
 */
export function BranchMap({ branches, chosen, onChoose, className, waiting }: Props) {
  const { lang } = useLang(), dark = useDark();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  // The shared map tells nobody how far it is: its marks, or its sentence, do.
  const watch = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const look = () => setState(box.querySelector('[data-branch]') ? 'ready' : [...box.children].some(({ textContent }) => textContent === BRANCHES[lang].mapFailed) ? 'failed' : 'loading');
    const watcher = new MutationObserver(look);
    watcher.observe(box, { childList: true, subtree: true });
    return () => watcher.disconnect();
  }, [lang]);
  return (
    <div ref={watch} className={className} data-state={state}>
      {state === 'loading' && waiting}
      <Suspense fallback={null}><Shared key={`${lang}${dark}`} en={lang === 'en'} dark={dark} branches={branches} selected={chosen} onSelect={onChoose} /></Suspense>
    </div>
  );
}
