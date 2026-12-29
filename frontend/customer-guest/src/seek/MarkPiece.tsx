import { ScanSearch, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { cutOut } from '../find/cut';
import type { Marked } from '../find/usePhotoSearch';
import { PHOTO } from '../find/words/photo';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { arrow, frame as frameOf, frameAt, pullFrame, SLIP, type Frame, type Grip, type Point, type Sheet } from '../parts/shapes';
import { FrameMarks } from './FrameMarks';
import '../styles/mark-piece.css';

/** How close two fingers can bring the photo. */
const CLOSEST = 6;
/** What a finger may touch around a corner, and how much of it lies inside the frame. */
const FINGER = 48, INSIDE = 12;
const between = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/** How close the photo is (1: all of it is seen), and which of its places stands in the middle. */
type View = { by: number; x: number; y: number };
const ALL: View = { by: 1, x: 0.5, y: 0 };
/** What the fingers do: one moves the frame or draws a new one, two bring the photo closer, and after them the last one does nothing. */
type Doing = { is: 'one'; grip: Grip | null; from: Point; at: Point; was: Frame; went: boolean } | { is: 'two'; apart: number; on: Point; by: number } | { is: 'over' };

/** The customer's photo, large, with a frame to put around one piece. `start`: the place that was marked before. */
export default function MarkPiece({ photo, start, onDone, onClose }: { photo: string; start: Marked | null; onDone: (marked: Marked, cut: File) => void; onClose: () => void }) {
  const { lang, t } = useLang(), words = PHOTO[lang], say = useToast();
  const box = useRef<HTMLDialogElement>(null), stage = useRef<HTMLDivElement>(null), image = useRef<HTMLImageElement>(null), whole = useRef<HTMLButtonElement>(null);
  const fingers = useRef(new Map<number, Point>()), doing = useRef<Doing | null>(null), sent = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 }), [low, setLow] = useState(start?.low ?? 0);
  const [view, setView] = useState(ALL), [chosen, setChosen] = useState<Frame | null>(start?.frame ?? null);

  useEffect(() => {
    const dialog = box.current, opener = document.activeElement;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const watch = new ResizeObserver(([{ contentRect: { width, height } }]) => setSize({ width, height }));
    watch.observe(stage.current!);
    return () => { watch.disconnect(); dialog.close(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }); };
  }, []);

  // One unit is the photo's width, also for its height: `unit` pixels of the screen. The photo fills the stage in one direction, and never leaves it.
  const ready = low > 0 && size.width > 0, fits = ready ? Math.min(size.width, size.height / low) : 1;
  const unit = fits * view.by, sheet: Sheet = { low, px: 1 / unit };
  const edge = (room: number, middle: number, long: number) => (long > room ? between(room / 2 - middle * unit, room - long, 0) : (room - long) / 2);
  const left = edge(size.width, view.x, unit), top = edge(size.height, view.y, low * unit);
  // Before the first press it stands in the middle, as large as a third of the photo.
  const side = Math.min(Math.min(1, low), Math.max(0.3 * Math.min(1, low), 72 / fits)), middle: Frame = [0.5 - side / 2, (low - side) / 2, 0.5 + side / 2, (low + side) / 2];
  const frame = chosen ?? middle;

  useEffect(() => { if (ready) whole.current?.focus({ preventScroll: true }); }, [ready]);

  const inStage = (event: PointerEvent): Point => { const on = stage.current!.getBoundingClientRect(); return [event.clientX - on.left, event.clientY - on.top]; };
  const onPhoto = ([x, y]: Point): Point => [(x - left) / unit, (y - top) / unit];
  const two = () => { const [[a, b], [c, d]] = [...fingers.current.values()]; return { apart: Math.max(1, Math.hypot(c - a, d - b)), middle: [(a + c) / 2, (b + d) / 2] as Point }; };
  const down = (event: PointerEvent) => {
    if (event.button || !ready) return;
    const at = inStage(event), now = doing.current;
    stage.current!.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, at);
    if (fingers.current.size === 1) {
      const grip = (event.target as Element).closest<HTMLElement>('[data-grip]')?.dataset.grip;
      doing.current = { is: 'one', grip: grip === undefined ? null : grip === 'all' ? grip : Number(grip), from: onPhoto(at), at, was: frame, went: false };
    } else if (fingers.current.size === 2 && now?.is === 'one') {
      // The first of the two fingers meant nothing for the frame.
      setChosen(now.was);
      const { apart, middle: on } = two();
      doing.current = { is: 'two', apart, on: onPhoto(on), by: view.by };
    } else doing.current = { is: 'over' };
  };
  const move = (event: PointerEvent) => {
    const now = doing.current;
    if (!now || !fingers.current.has(event.pointerId)) return;
    const at = inStage(event);
    fingers.current.set(event.pointerId, at);
    if (now.is === 'two') {
      const { apart, middle: [x, y] } = two(), by = between(now.by * apart / now.apart, 1, CLOSEST), wide = fits * by;
      // The place between the fingers stays between them.
      const centre = (room: number, finger: number, on: number, long: number) => (long * wide > room ? between(on + (room / 2 - finger) / wide, room / 2 / wide, long - room / 2 / wide) : long / 2);
      setView({ by, x: centre(size.width, x, now.on[0], 1), y: centre(size.height, y, now.on[1], low) });
    } else if (now.is === 'one') {
      now.went ||= Math.hypot(at[0] - now.at[0], at[1] - now.at[1]) >= (now.grip === null ? SLIP : SLIP / 3);
      if (!now.went) return;
      const to = onPhoto(at);
      setChosen(now.grip === null ? frameOf(now.from, to, sheet) ?? now.was : pullFrame(now.was, now.grip, to[0] - now.from[0], to[1] - now.from[1], sheet));
    }
  };
  const up = (event: PointerEvent) => {
    const now = doing.current;
    if (!fingers.current.delete(event.pointerId) || !now) return;
    if (now.is === 'one') {
      if (event.type === 'pointercancel') setChosen(now.was);
      else if (!now.went) {
        // From close by the frame can be larger than the screen: a press brings it with all four corners in sight.
        const [x, y, right, bottom] = now.was, share = view.by > 1 ? Math.min(1, size.width / 2 / ((right - x) * unit), size.height / 2 / ((bottom - y) * unit)) : 1;
        setChosen(frameAt([x, y, x + (right - x) * share, y + (bottom - y) * share], now.from, sheet));
      }
    }
    doing.current = fingers.current.size ? { is: 'over' } : null;
  };
  const keys = (event: KeyboardEvent, grip: Grip) => {
    const step = arrow(event, sheet);
    if (!step) return;
    event.preventDefault();
    setChosen(pullFrame(frame, grip, ...step, sheet));
  };
  const search = async () => {
    if (!ready || sent.current) return;
    sent.current = true;
    try {
      await image.current!.decode();
      onDone({ frame, low }, await cutOut(image.current!, frame));
    } catch (error) {
      console.error('MarkPiece: the piece could not be cut out of the photo', error);
      sent.current = false;
      say({ text: words.errors.generic, kind: 'error' });
    }
  };

  const [a, b, c, d] = [left + frame[0] * unit, top + frame[1] * unit, left + frame[2] * unit, top + frame[3] * unit];
  /** A corner is touched from outside, so that the hand does not lie on the piece, and at the edge of the screen further in. */
  const reach = (at: number, outwards: 1 | -1, long: number, room: number) => { const inside = Math.min(INSIDE, long / 3); return between(outwards < 0 ? at + inside - FINGER : at - inside, 0, Math.max(0, room - FINGER)); };
  const corners = [[a, b, -1, -1], [c, b, 1, -1], [c, d, 1, 1], [a, d, -1, 1]] as const;
  // The marks stand a little outside the frame, and still on the screen.
  const out = (room: number) => `${between(room, 0, 5)}px`;
  return (
    <dialog ref={box} className="pictures mark-piece" aria-label={words.markTitle} onCancel={(event) => { event.preventDefault(); onClose(); }} onKeyDown={(event) => { if (event.key === 'Escape') event.stopPropagation(); /* The assistant listens on the whole page. */ }}>
      <div className="mark-top"><h2>{words.markTitle}</h2><button type="button" className="icon close-x" onClick={onClose} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button></div>
      <div ref={stage} className="mark-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="mark-photo" hidden={!ready} style={{ left, top, inlineSize: unit, blockSize: low * unit }}>
          <img ref={image} src={photo} alt={words.previewAlt} draggable={false} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setLow(naturalHeight / naturalWidth)} />
          <span style={{ left: frame[0] * unit, top: frame[1] * unit, inlineSize: (frame[2] - frame[0]) * unit, blockSize: (frame[3] - frame[1]) * unit }} />
        </div>
        {ready && (
          <>
            <button ref={whole} type="button" data-grip="all" aria-label={words.frame} style={{ left: a, top: b, inlineSize: c - a, blockSize: d - b }} onKeyDown={(event) => keys(event, 'all')} />
            {corners.map(([x, y, across, along], i) => <button key={i} type="button" data-grip={i} aria-label={words.corners[i]} style={{ left: reach(x, across, c - a, size.width), top: reach(y, along, d - b, size.height) }} onKeyDown={(event) => keys(event, i)} />)}
            <div className="mark-frame" style={{ left: a, top: b, inlineSize: c - a, blockSize: d - b, '--out-left': out(a), '--out-top': out(b), '--out-right': out(size.width - c), '--out-bottom': out(size.height - d) } as CSSProperties}><FrameMarks /></div>
          </>
        )}
      </div>
      <div className="mark-do"><button type="button" className="solid" onClick={() => void search()}><ScanSearch aria-hidden /> {words.markDone}</button><button type="button" className="link" onClick={onClose}>{words.markCancel}</button></div>
    </dialog>
  );
}
