import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useLang } from '../lib/lang';
import { middle, points, pull, type Grip, type Point, type Shape, type Sheet } from './shapes';

/** The rectangle and the circle without a finger or a mouse: a button puts the shape down, the arrow keys move it and its points. All of it is seen only while the keyboard is on it. */
export function Grips({ kind, live, sheet, place, onPut, onSee, onPull, onDrop }: {
  kind: 'rect' | 'circle'; live: Shape | null; sheet: Sheet;
  /** Where a place of the photo stands in the box, from 0 to 1. */
  place: (point: Point) => Point;
  onPut: () => void; onSee: (point: Point) => void; onPull: (next: Shape) => void;
  /** `again`: the same point goes on, and that is no new step. */
  onDrop: (next: Shape, again: boolean) => void;
}) {
  const { t } = useLang(), whole = useRef<HTMLButtonElement>(null), wants = useRef(false), moved = useRef<Shape | null>(null), again = useRef(false);
  useEffect(() => { if (wants.current && whole.current) { wants.current = false; whole.current.focus({ preventScroll: true }); } });
  const rect = kind === 'rect', all = live ? points(live) : [];
  const names = rect ? all.map((_, i) => t(`الزاوية ${i + 1}، تتحرك بالأسهم`, `Corner ${i + 1}, moves with the arrow keys`))
    : [t('النقطة اليمنى، تتحرك بالأسهم', 'Right point, moves with the arrow keys'), t('النقطة السفلى، تتحرك بالأسهم', 'Bottom point, moves with the arrow keys'), t('النقطة اليسرى، تتحرك بالأسهم', 'Left point, moves with the arrow keys'), t('النقطة العليا، تتحرك بالأسهم', 'Top point, moves with the arrow keys')];
  const keys = (event: KeyboardEvent, grip: Grip) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step || !live) return;
    event.preventDefault();
    // A key that is held down goes in longer steps.
    const by = (event.repeat ? 12 : 4) * sheet.px;
    moved.current = pull(live, grip, step[0] * by, step[1] * by, sheet);
    onPull(moved.current);
  };
  const drop = () => { if (moved.current) onDrop(moved.current, again.current); again.current ||= Boolean(moved.current); moved.current = null; };
  const grip = (which: Grip, point: Point, name: string) => {
    const [left, top] = place(point);
    return <button key={which} ref={which === 'all' ? whole : undefined} type="button" aria-label={name} style={{ left: `${left * 100}%`, top: `${top * 100}%` }} onFocus={() => { if (left < 0 || left > 1 || top < 0 || top > 1) onSee(point); }} onKeyDown={(event) => keys(event, which)} onKeyUp={drop} onBlur={() => { drop(); again.current = false; }} />;
  };
  return (
    <div className="rp-grips" role="group" aria-label={rect ? t('المستطيل', 'The rectangle') : t('الدائرة', 'The circle')}>
      <button type="button" className="outline" onClick={() => { wants.current = true; onPut(); }}>{rect ? t('ضع مستطيلاً في وسط الصورة', 'Put a rectangle in the middle of the photo') : t('ضع دائرة في وسط الصورة', 'Put a circle in the middle of the photo')}</button>
      {live && grip('all', middle(live), rect ? t('المستطيل كله، يتحرك بالأسهم', 'The whole rectangle, moves with the arrow keys') : t('الدائرة كلها، تتحرك بالأسهم', 'The whole circle, moves with the arrow keys'))}
      {all.map((point, i) => grip(i, point, names[i]))}
    </div>
  );
}
