import { Undo2 } from 'lucide-react';
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useLang } from '../lib/lang';

type Point = [number, number];
/** Whoever chose the shape with the keyboard cannot touch the photo: all points stand there already, and the arrow keys move them. */
const around = (many: 4 | 8): Point[] => Array.from({ length: many }, (_, i) => { const turn = ((i + 0.5) / many) * 2 * Math.PI - Math.PI; return [0.5 + 0.4 * Math.cos(turn), 0.5 + 0.3 * Math.sin(turn)]; });
/** The engine did not find the lid: the customer says what shape it has and touches its corners. */
export function Corners({ url, ratio, busy, onDone }: { url: string; ratio: number; busy: boolean; onDone: (corners: Point[]) => void }) {
  const { t } = useLang();
  const [many, setMany] = useState<4 | 8 | null>(null), [points, setPoints] = useState<Point[]>([]), [held, setHeld] = useState<number | null>(null), box = useRef<HTMLDivElement>(null);
  const left = many ? many - points.length : 0;
  const at = (event: PointerEvent): Point => { const { left: x, top: y, width, height } = box.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (event.clientX - x) / width)), Math.min(1, Math.max(0, (event.clientY - y) / height))]; };
  const put = (which: number, point: Point) => setPoints((was) => (which === was.length ? [...was, point] : was.map((one, i) => (i === which ? point : one))));
  const down = (event: PointerEvent) => {
    if (!many || event.button || !event.isPrimary) return;
    event.preventDefault();
    const own = (event.target as Element).closest('[data-point]'), which = own ? Number(own.getAttribute('data-point')) : points.length;
    if (which >= many) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHeld(which); if (!own) put(which, at(event));
  };
  const keys = (event: KeyboardEvent, which: number) => {
    const step = { ArrowLeft: [-0.005, 0], ArrowRight: [0.005, 0], ArrowUp: [0, -0.005], ArrowDown: [0, 0.005] }[event.key];
    if (step) { event.preventDefault(); const [x, y] = points[which]; put(which, [Math.min(1, Math.max(0, x + step[0])), Math.min(1, Math.max(0, y + step[1]))]); }
  };
  const seen = held === null ? null : points[held];
  if (!many) {
    return (
      <div className="rp-shapes">
        {([[4, t('4 زوايا', '4 corners'), '/repair/lid-4.webp'], [8, t('8 زوايا', '8 corners'), '/repair/lid-8.webp']] as const).map(([n, name, src]) => (
          <button key={n} type="button" onClick={(event) => { setMany(n); if (!event.detail) setPoints(around(n)); }}><img src={src} alt="" width={640} height={395} /><span className="solid">{t(`غطاء صندوقي له ${name}`, `My lid has ${name}`)}</span></button>
        ))}
      </div>
    );
  }
  const first = t('المس أول زاوية من زوايا الغطاء العلوي، ثم أكمل بالدور.', 'Touch the first corner of the top of the lid, then go around.'), whole = t('هذا هو الغطاء؟ تستطيع أن تحرّك أي نقطة.', 'Is this the lid? You can move any point.');
  const next = (more: number) => t(`المس الزاوية التالية. الباقي: ${more}`, `Touch the next corner. ${more} to go`);
  return (
    <>
      <p className="rp-count"><span role="status">{left ? points.length ? next(left) : first : whole}</span>{[first, next(8), whole].map((one) => <span key={one} aria-hidden="true">{one}</span>)}</p>
      <div ref={box} className="rp-pic rp-corners" style={{ '--ratio': ratio } as CSSProperties} onPointerDown={down} onPointerMove={(event) => { if (held !== null) put(held, at(event)); }} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}>
        <img src={url} alt={t('صورة صندوقك', 'The photo of your box')} draggable={false} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{[0, 1].map((n) => (left ? <polyline key={n} points={points.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')} /> : <polygon key={n} points={points.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')} />))}</svg>
        {points.map(([x, y], i) => <button key={i} type="button" data-point={i} data-held={held === i || undefined} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onKeyDown={(event) => keys(event, i)} aria-label={t(`الزاوية ${i + 1}، تتحرك بالأسهم`, `Corner ${i + 1}, moves with the arrow keys`)}><b>{i + 1}</b></button>)}
        {seen && <span className="rp-loupe" aria-hidden="true" data-under={seen[1] < 0.35 || undefined} style={{ left: `clamp(70px, ${seen[0] * 100}%, calc(100% - 70px))`, top: `${seen[1] * 100}%` }}><img src={url} alt="" draggable={false} style={{ left: `calc(50% - ${seen[0] * 100} * var(--big) / 100)`, top: `calc(50% - ${seen[1] * 100} * var(--big) / var(--ratio) / 100)` }} /></span>}
      </div>
      <div className="rp-tools">
        <button type="button" className="outline" onClick={() => { if (points.length) setPoints(points.slice(0, -1)); else setMany(null); }}><Undo2 aria-hidden /> {points.length ? t('تراجع', 'Undo') : t('شكل آخر', 'Another shape')}</button>
        <button type="button" className="solid" aria-disabled={left > 0 || busy || undefined} onClick={() => { if (!left && !busy) onDone(points); }}>{busy ? t('جارٍ الإرسال…', 'Sending…') : t('أكمل تحضير الصورة', 'Go on with the picture')}</button>
      </div>
    </>
  );
}
