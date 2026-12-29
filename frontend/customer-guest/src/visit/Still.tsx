import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { useLang } from '../lib/lang';
import { useDark } from '../lib/theme';
import type { Branch } from '../reading/useBranches';

// Made with assets/still-map.mjs from the live map itself. It prints HOME: the branches the pictures are centred on, west, east, south and north.
const HOME = [36.2929, 36.3155, 33.5087, 33.5217];
/** Places on the flat map, both from 0 to 1 over the whole world. */
const X = (lng: number) => (lng + 180) / 360, Y = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
const box = (xs: number[], ys: number[]) => { const w = Math.min(...xs), e = Math.max(...xs), n = Math.min(...ys), s = Math.max(...ys); return { x: (w + e) / 2, y: (n + s) / 2, wide: e - w, high: s - n }; };
const home = box([X(HOME[0]), X(HOME[1])], [Y(HOME[2]), Y(HOME[3])]);

/** Where the pictures lie under these branches, counted in the width of HOME. Null: they reach further than the pictures do. */
export function stillOf(branches: Branch[]) {
  const now = branches.length ? box(branches.map(({ lng }) => X(lng)), branches.map(({ lat }) => Y(lat))) : home;
  const units = { x: (home.x - now.x) / home.wide, y: (home.y - now.y) / home.wide, wide: now.wide / home.wide, high: now.high / home.wide };
  const larger = Math.max(units.wide, units.high * (home.wide / home.high));
  if (Math.abs(units.x) + 0.7 * larger > 1.1 || Math.abs(units.y) + 0.62 * larger > 0.85) return null;
  return { ...units, signs: branches.map((branch) => ({ branch, x: (X(branch.lng) - now.x) / home.wide, y: (Y(branch.lat) - now.y) / home.wide })) };
}
const at = (x: number, y: number) => ({ '--x': x, '--y': y }) as CSSProperties;

type Props = { still: NonNullable<ReturnType<typeof stillOf>>; chosen: number | null; onChoose: (id: number) => void; onHere: () => void; onBroken: () => void };
/**
 * The map before the map: a picture of it, framed the way MapLibre will frame it (56 px around the branches, never nearer than its zoom 15), with the same signs on the same
 * places. So the live map can take its place without a jump, and where that one never comes this one stays.
 */
export function Still({ still, chosen, onChoose, onHere, onBroken }: Props) {
  const { t, lang } = useLang(), dark = useDark(), signs = useRef<HTMLDivElement>(null);
  const file = (shape: string) => `/map/branches-${lang}-${dark ? 'dark' : 'light'}-${shape}.webp`;
  // Whoever stands on a sign with the keyboard stands on the same sign of the live map afterwards.
  useLayoutEffect(() => {
    const here = signs.current;
    return () => {
      const map = here?.parentElement, id = here?.querySelector<HTMLElement>('button:focus')?.dataset.branch;
      if (id) requestAnimationFrame(() => map?.querySelector<HTMLElement>(`.maplibregl-map [data-branch="${id}"]`)?.focus({ preventScroll: true }));
    };
  }, []);
  const frame = { '--wide': still.wide, '--high': still.high } as CSSProperties;
  return (
    <>
      <div className="vs-still" style={frame}>
        <picture>
          <source media="(max-width: 480px)" srcSet={file('small')} width={1300} height={1005} />
          <img src={file('wide')} width={2400} height={790} alt={t('خريطة دمشق', 'Map of Damascus')} fetchPriority="high" decoding="sync" draggable={false} style={at(still.x, still.y)} onLoad={onHere} onError={onBroken} />
        </picture>
      </div>
      <div ref={signs} className="vs-signs" style={frame}>
        {still.signs.map(({ branch: { id, name, open }, x, y }) => <button key={id} type="button" data-branch={id} data-open={open || undefined} aria-pressed={id === chosen} style={at(x, y)} onClick={() => onChoose(id)}><span><bdi>{name}</bdi></span></button>)}
        <p dir="ltr"><a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a></p>
      </div>
    </>
  );
}
