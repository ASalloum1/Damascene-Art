import { Hand, Undo2, ZoomIn, ZoomOut, Trash2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useLang } from '../lib/lang';
import { useMedia } from '../lib/media';
import { Grips } from './Grips';
import { Kit } from './Kit';
import { Loupe } from './Loupe';
import { paint } from './photo';
import { around, middle, points, shape, type Grip, type Point, type Shape, type Sheet, type Stroke, type Tool } from '../parts/shapes';

/** The brush and the eraser are as wide as a finger on the screen. Closer up they cover less of the box. */
const FINGER = 22;
/** Konva moves the shapes, and is no part of the site: `Repair` fetches it with the photo. Without it everything can still be painted. */
const Scene = lazy(() => import('./Scene').catch((error: unknown) => { console.warn('Paint: the points of the shapes did not arrive', error); return { default: () => null }; }));

type Doing = { finger: number; from: Point; now: Stroke | null };

/** The customer paints the broken place, with a finger or a mouse and with one of five tools. The photo stays visible under the paint. */
export function Paint({ url, ratio, strokes, open, onChange, tool, onTool, field }: {
  url: string; ratio: number; strokes: Stroke[];
  /** Whether the last step is a shape that can still be moved. */
  open: boolean; onChange: (strokes: Stroke[], open: boolean) => void; tool: Tool; onTool: (tool: Tool) => void; field: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useLang(), small = useMedia('(max-width: 900px)');
  const inner = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), doing = useRef<Doing | null>(null), before = useRef<Stroke[][]>([]);
  const [zoom, setZoom] = useState({ by: 1, x: 0.5, y: 0.5 }), [touched, setTouched] = useState(strokes.length > 0), [steps, setSteps] = useState(0), [box, setBox] = useState({ width: 0, height: 0 });
  // A shape on its way: not a step yet.
  const [pulled, setPulled] = useState<Shape | null>(null), [held, setHeld] = useState<{ grip: Grip; touch: boolean } | null>(null), [begun, setBegun] = useState(false);
  const last = strokes.at(-1), live = pulled ?? (open && last && !('r' in last) && last.kind === tool ? last : null), { by } = zoom, sheet: Sheet = { low: 1 / ratio, px: 1 / (box.width * by || 1) };

  const draw = () => {
    const to = canvas.current;
    if (!to) return;
    const width = Math.round(Math.min(1400, field.current!.clientWidth * Math.min(2, devicePixelRatio) * 1.5)), height = Math.round(width / ratio);
    if (to.width !== width || to.height !== height) { to.width = width; to.height = height; }
    const ink = to.getContext('2d')!, now = doing.current?.now;
    ink.clearRect(0, 0, width, height); ink.strokeStyle = getComputedStyle(to).color;
    paint(ink, [...(pulled ? [...strokes.slice(0, -1), pulled] : strokes), ...(now ? [now] : [])], width);
  };
  useEffect(draw);
  useEffect(() => { const watch = new ResizeObserver(([{ contentRect: { width, height } }]) => setBox({ width, height })); watch.observe(field.current!); return () => watch.disconnect(); }, [field]);

  const change = (next: Stroke[], movable: boolean, again = false) => { if (!again) { before.current.push(strokes); setSteps(before.current.length); } onChange(next, movable); };
  const at = (event: { clientX: number; clientY: number }): Point => { const on = inner.current!.getBoundingClientRect(); return [(event.clientX - on.left) / on.width, (event.clientY - on.top) / on.width]; };
  const down = (event: PointerEvent) => {
    if (event.button || !event.isPrimary || doing.current || held) return;
    const from = at(event), r = FINGER / inner.current!.getBoundingClientRect().width;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    // The line around a place is thin until it closes.
    doing.current = { finger: event.pointerId, from, now: tool === 'brush' ? { r, at: [...from] } : tool === 'eraser' ? { kind: tool, r, at: [...from] } : tool === 'around' ? { r: r / 12, at: [...from] } : null };
    setTouched(true); draw();
  };
  const move = (event: PointerEvent) => {
    const one = doing.current;
    if (!one || one.finger !== event.pointerId) return;
    if (tool === 'rect' || tool === 'circle') { one.now = shape(tool, one.from, at(event), sheet); if (one.now) setBegun(true); }
    else {
      const line = one.now!.at;
      for (const each of [...(event.nativeEvent.getCoalescedEvents?.() ?? []), event]) { const next = at(each); if (Math.hypot(next[0] - line.at(-2)!, next[1] - line.at(-1)!) >= sheet.px) line.push(...next); }
    }
    draw();
  };
  const up = (event: PointerEvent) => {
    const one = doing.current;
    if (!one || one.finger !== event.pointerId) return;
    doing.current = null; setBegun(false);
    const done = tool === 'around' ? around(one.now!.at, sheet) : tool === 'eraser' && !strokes.length ? null : one.now;
    if (done) change([...strokes, neat(done)], !('r' in done)); else draw();
  };
  const drop = (moved: Shape, again = false) => { const next = neat(moved); setPulled(null); setHeld(null); if (String(next.at) !== String(last?.at)) change([...strokes.slice(0, -1), next], true, again); };
  const undo = () => {
    if (doing.current || held) return;
    const was = before.current.pop() ?? strokes.slice(0, -1), end = was.at(-1);
    setSteps(before.current.length); onChange(was, Boolean(end && !('r' in end) && end.kind === tool));
  };
  const put = () => {
    if (tool !== 'rect' && tool !== 'circle') return;
    const x = zoom.x, y = zoom.y / ratio, wide = 0.15 / by, high = tool === 'rect' ? wide / 2 : 0, next = shape(tool, [x - wide, y - high], [x + wide, y + high], sheet);
    if (next) { setTouched(true); change([...strokes, neat(next)], true); }
  };

  // Closer to what was painted last, or to the middle.
  const closer = () => {
    const to = Math.min(4, by * 2), [x, y] = by === 1 && last ? middle(last) : [zoom.x, zoom.y / ratio];
    setZoom({ by: to, x: hold(x, to), y: hold(y * ratio, to) });
  };
  const farther = () => setZoom((was) => { const to = was.by / 2; return { by: to, x: hold(was.x, to), y: hold(was.y, to) }; });
  const go = (x: number, y: number) => setZoom((was) => ({ ...was, x: hold(x, was.by), y: hold(y, was.by) }));
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[event.key];
    if (step) { event.preventDefault(); go(zoom.x + step[0], zoom.y + step[1]); }
  };
  const left = -(zoom.x * by - 0.5) * 100, top = -(zoom.y * by - 0.5) * 100, place = ([x, y]: Point): Point => [(x - zoom.x) * by + 0.5, (y * ratio - zoom.y) * by + 0.5];
  const under = live && held?.touch && held.grip !== 'all' ? points(live)[held.grip] : null;
  return (
    <>
      <Kit tool={tool} onTool={(next) => { if (!doing.current && !held) onTool(next); }} />
      <div ref={field} className="rp-paint rp-pic" style={{ '--ratio': ratio } as object} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="rp-view"><div ref={inner} className="rp-pic-in" style={{ transform: `translate(${left}%, ${top}%) scale(${by})` }}><img src={url} alt={t('صورة صندوقك', 'The photo of your box')} draggable={false} /><canvas ref={canvas} aria-hidden="true" /></div></div>
        {!touched && tool === 'brush' && <span className="rp-show" aria-hidden="true"><i /><Hand /></span>}
        {live && !begun && box.width > 0 && <Suspense fallback={null}><Scene shape={live} held={held?.grip ?? null} box={box} photo={inner} zoom={zoom} ratio={ratio} small={small} onHold={(grip, touch) => setHeld({ grip, touch })} onPull={setPulled} onDrop={drop} /></Suspense>}
        {(tool === 'rect' || tool === 'circle') && <Grips kind={tool} live={live} sheet={sheet} place={place} onPut={put} onSee={([x, y]) => go(x, y * ratio)} onPull={setPulled} onDrop={drop} />}
        {under && <Loupe url={url} seen={[under[0], under[1] * ratio]} at={place(under)} by={by} />}
      </div>
      <div className="rp-tools">
        <button type="button" className="outline" onClick={undo} aria-disabled={!steps && !strokes.length || undefined}><Undo2 aria-hidden /> {t('تراجع', 'Undo')}</button>
        <button type="button" className="outline" onClick={() => { if (strokes.length && !held) change([], false); }} aria-disabled={!strokes.length || undefined}><Trash2 aria-hidden /> {t('امسح الكل', 'Clear all')}</button>
        <button type="button" className="outline" onClick={closer} aria-disabled={by >= 4 || undefined}><ZoomIn aria-hidden /> {t('كبّر', 'Closer')}</button>
        {by > 1 && <button type="button" className="outline" onClick={farther}><ZoomOut aria-hidden /> {t('صغّر', 'Farther')}</button>}
      </div>
      {by > 1 && (
        <div className="rp-map">
          <button type="button" style={{ '--ratio': ratio } as object} onKeyDown={keys} onClick={(event) => { const on = event.currentTarget.getBoundingClientRect(); if (event.detail) go((event.clientX - on.left) / on.width, (event.clientY - on.top) / on.height); }}>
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
/** Numbers no finer than the photo itself. */
const neat = <T extends Stroke>(one: T): T => ({ ...one, at: one.at.map((n) => Math.round(n * 1e4) / 1e4) });
