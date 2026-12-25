import { Hand, Undo2, ZoomIn, ZoomOut, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useLang } from '../lib/lang';
import { paint, type Stroke } from './photo';

/** The brush is as wide as a finger on the screen. Closer up it covers less of the box. */
const FINGER = 22;

/** The customer paints the broken place with a finger. The photo stays visible under the paint. */
export function Paint({ url, ratio, strokes, onChange, field }: { url: string; ratio: number; strokes: Stroke[]; onChange: (strokes: Stroke[]) => void; field: RefObject<HTMLDivElement | null> }) {
  const { t } = useLang();
  const inner = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), drawing = useRef<Stroke | null>(null), before = useRef<Stroke[][]>([]);
  const [zoom, setZoom] = useState({ by: 1, x: 0.5, y: 0.5 }), [touched, setTouched] = useState(strokes.length > 0), [steps, setSteps] = useState(0);
  const all = useRef(strokes);

  const draw = () => {
    const to = canvas.current;
    if (!to) return;
    const width = Math.round(Math.min(1400, field.current!.clientWidth * Math.min(2, devicePixelRatio) * 1.5)), height = Math.round(width / ratio);
    if (to.width !== width || to.height !== height) { to.width = width; to.height = height; }
    const ink = to.getContext('2d')!;
    ink.clearRect(0, 0, width, height); ink.strokeStyle = getComputedStyle(to).color;
    paint(ink, drawing.current ? [...all.current, drawing.current] : all.current, width);
  };
  useEffect(() => { all.current = strokes; draw(); });
  useEffect(() => { const watch = new ResizeObserver(() => draw()); watch.observe(field.current!); return () => watch.disconnect(); });

  const change = (next: Stroke[]) => { before.current.push(strokes); setSteps(before.current.length); onChange(next); };
  const at = (event: { clientX: number; clientY: number }) => { const box = inner.current!.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.width]; };
  const down = (event: PointerEvent) => {
    if (event.button || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = { r: FINGER / inner.current!.getBoundingClientRect().width, at: at(event) };
    setTouched(true); draw();
  };
  const move = (event: PointerEvent) => {
    if (!drawing.current || !event.isPrimary) return;
    for (const one of event.nativeEvent.getCoalescedEvents?.() ?? []) drawing.current.at.push(...at(one));
    drawing.current.at.push(...at(event));
    draw();
  };
  const up = () => { const one = drawing.current; if (!one) return; drawing.current = null; change([...strokes, { r: one.r, at: one.at.map((n) => Math.round(n * 1e4) / 1e4) }]); };
  const undo = () => { const last = before.current.pop(); setSteps(before.current.length); onChange(last ?? strokes.slice(0, -1)); };

  const closer = () => {
    // Closer to what was painted last, or to the middle.
    const last = strokes.at(-1)?.at, to = Math.min(4, zoom.by * 2);
    setZoom(zoom.by === 1 && last ? { by: to, x: hold(last.at(-2)!, to), y: hold(last.at(-1)! * ratio, to) } : { by: to, x: hold(zoom.x, to), y: hold(zoom.y, to) });
  };
  const farther = () => setZoom((was) => { const by = was.by / 2; return { by, x: hold(was.x, by), y: hold(was.y, by) }; });
  const go = (x: number, y: number) => setZoom((was) => ({ ...was, x: hold(x, was.by), y: hold(y, was.by) }));
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[event.key];
    if (step) { event.preventDefault(); go(zoom.x + step[0], zoom.y + step[1]); }
  };
  const { by } = zoom, left = -(zoom.x * by - 0.5) * 100, top = -(zoom.y * by - 0.5) * 100;
  return (
    <>
      <div ref={field} className="rp-paint rp-pic" style={{ '--ratio': ratio } as object} data-first={!touched || undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={inner} className="rp-pic-in" style={{ inlineSize: `${by * 100}%`, blockSize: `${by * 100}%`, left: `${left}%`, top: `${top}%` }}><img src={url} alt={t('صورة صندوقك', 'The photo of your box')} draggable={false} /><canvas ref={canvas} aria-hidden="true" /></div>
        {!touched && <span className="rp-show" aria-hidden="true"><i /><Hand /></span>}
      </div>
      <div className="rp-tools">
        <button type="button" className="outline" onClick={undo} aria-disabled={!steps && !strokes.length || undefined}><Undo2 aria-hidden /> {t('تراجع', 'Undo')}</button>
        <button type="button" className="outline" onClick={() => { if (strokes.length) change([]); }} aria-disabled={!strokes.length || undefined}><Trash2 aria-hidden /> {t('امسح الكل', 'Clear all')}</button>
        <button type="button" className="outline" onClick={closer} aria-disabled={by >= 4 || undefined}><ZoomIn aria-hidden /> {t('كبّر', 'Closer')}</button>
        {by > 1 && <button type="button" className="outline" onClick={farther}><ZoomOut aria-hidden /> {t('صغّر', 'Farther')}</button>}
      </div>
      {by > 1 && (
        <div className="rp-map">
          <button type="button" style={{ '--ratio': ratio } as object} onKeyDown={keys} onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); if (event.detail) go((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height); }}>
            <img src={url} alt={t('الصورة كاملة: اختر المكان الذي تريد رؤيته', 'The whole photo: choose the place that you want to see')} /><i style={{ inlineSize: `${100 / by}%`, blockSize: `${100 / by}%`, left: `${(zoom.x - 0.5 / by) * 100}%`, top: `${(zoom.y - 0.5 / by) * 100}%` }} />
          </button>
          <p>{t('اضغط على المكان الذي تريد أن تراه عن قرب.', 'Press the place that you want to see closer.')}</p>
        </div>
      )}
    </>
  );
}
/** The middle of the view stays far enough from the edge of the photo. */
const hold = (at: number, by: number) => Math.min(1 - 0.5 / by, Math.max(0.5 / by, at));
