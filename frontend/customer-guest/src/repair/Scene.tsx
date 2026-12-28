import Konva from 'konva/lib/Core.js';
import 'konva/lib/shapes/Circle.js';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Circle, Group, Layer, Shape as Drawn, Stage } from 'react-konva/lib/ReactKonvaCore.js';
import { points, pull, trace, type Grip, type Shape, type Sheet } from '../parts/shapes';

Konva.dragButtons = [0];
type Held = Konva.KonvaEventObject<Event>;
/** Konva takes colours, not classes: the paper and the ink of everything that lies on a photo (`repair.css`). */
const PAPER = '#fffaf0', INK = '#1d0b0b';
/** The stage is this much larger than the box on every side: a point on the photo's edge is whole, and a finger finds it from outside too. The tools above and below stand this far away. */
const ROOM = 14;
/** Half of what a finger may touch around a point. */
const FINGER = 22;

/** From where to where a finger takes hold of a point, along one axis in pixels of the box. Towards the middle of a small shape it is less, so that the middle still moves all of it. At the edge of the stage it goes further in. */
function reach(at: number, middle: number, end: number): [number, number] {
  const free = (towards: boolean) => (towards ? (Math.abs(at - middle) * 2) / 3 : Infinity), before = free(at - middle > 1), after = free(middle - at > 1);
  const under = Math.max(0, FINGER - ROOM - at), over = Math.max(0, FINGER - ROOM - (end - at));
  return [at - Math.min(before, FINGER + over, at + ROOM), at + Math.min(after, FINGER + under, end + ROOM - at)];
}

/** The shape that can still be changed: its edge, its points, and the hand on them. What it covers is painted by `Paint`, so that it looks like all other paint. */
export default function Scene({ shape, held, box, photo, zoom, ratio, small, onHold, onPull, onDrop }: {
  shape: Shape; held: Grip | null; small: boolean;
  /** The size of the box in pixels, and the photo in it, that may be larger. */
  box: { width: number; height: number }; photo: RefObject<HTMLDivElement | null>; zoom: { by: number; x: number; y: number }; ratio: number;
  onHold: (grip: Grip, touch: boolean) => void; onPull: (next: Shape) => void; onDrop: (next: Shape) => void;
}): ReactNode {
  const stage = useRef<Konva.Stage>(null), from = useRef(shape), now = useRef(shape);
  const { width, height } = box, { by, x, y } = zoom, px = 1 / (width * by), sheet: Sheet = { low: 1 / ratio, px };

  // One unit of the stage is the photo's width. While the photo comes closer, the stage goes along with it.
  useLayoutEffect(() => {
    let frame = 0;
    const follow = () => {
      const on = photo.current!, at = on.getBoundingClientRect(), view = on.parentElement!.getBoundingClientRect();
      stage.current?.setAttrs({ x: ROOM + at.left - view.left, y: ROOM + at.top - view.top, scaleX: at.width, scaleY: at.width });
      if (on.getAnimations().length) frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [photo, width, by, x, y]);

  // A node's name says what it takes hold of.
  const start = ({ target, evt }: Held) => { from.current = now.current = shape; onHold(target.name() === 'all' ? 'all' : Number(target.name()), evt.type.startsWith('touch')); };
  const move = ({ target }: Held) => {
    const which = target.name() === 'all' ? 'all' : Number(target.name()), [wasX, wasY] = which === 'all' ? [0, 0] : points(shape)[which];
    now.current = pull(which === 'all' ? from.current : shape, which, target.x() - wasX, target.y() - wasY, sheet);
    const [x, y] = which === 'all' ? [0, 0] : points(now.current)[which];
    target.position({ x, y }); onPull(now.current);
  };
  const all = points(shape), centre = all.reduce(([a, b], one) => [a + one[0] / all.length, b + one[1] / all.length], [0, 0]);
  const inBox = (at: readonly number[]) => [(at[0] - x) * width * by + width / 2, (at[1] - y / ratio) * width * by + height / 2], [cx, cy] = inBox(centre);
  return (
    <Stage ref={stage} className="rp-scene" width={width + 2 * ROOM} height={height + 2 * ROOM}>
      <Layer onPointerDown={({ evt }: Konva.KonvaEventObject<PointerEvent>) => evt.stopPropagation() /* The box below would begin a new shape. */}
        onMouseOver={({ target }: Held) => { target.getStage()!.container().style.cursor = target.name() === 'all' ? 'move' : 'grab'; }} onMouseOut={({ target }: Held) => { target.getStage()!.container().style.cursor = ''; }}
        onDragStart={start} onDragEnd={() => onDrop(now.current)}>
        <Group clipX={x - 0.5 / by} clipY={(y - 0.5 / by) / ratio} clipWidth={1 / by} clipHeight={1 / ratio / by}>
          <Drawn name="all" draggable={shape.kind !== 'around'} onDragMove={move} listening={shape.kind !== 'around'} dash={shape.kind === 'around' ? [6 * px, 4 * px] : undefined} fill="transparent" stroke={INK} opacity={0.75} strokeWidth={1.5 * px}
            sceneFunc={(pen, node) => { pen.beginPath(); trace(pen, shape, 1); pen.fillStrokeShape(node); }} />
        </Group>
        {all.map((at, i) => {
          const [left, top] = inBox(at);
          // Out of sight from close by. The held one stays: Konva forgets the hand when its node goes.
          if (held !== i && (left < -1 || top < -1 || left > width + 1 || top > height + 1)) return null;
          const [a, c] = reach(left, cx, width), [b, d] = reach(top, cy, height), hold = held === i;
          return (
            <Group key={i}>
              {hold && <Circle x={at[0]} y={at[1]} radius={(small ? 11 : 10) * px} stroke={INK} strokeWidth={1.5 * px} listening={false} />}
              <Circle name={String(i)} draggable onDragMove={move} x={at[0]} y={at[1]} radius={(small ? 9 : 8) * px} fill={hold ? 'transparent' : PAPER} stroke={hold ? PAPER : INK} strokeWidth={2.5 * px} hitStrokeWidth={0}
                hitFunc={(pen, node) => { pen.beginPath(); pen.rect((a - left) * px, (b - top) * px, (c - a) * px, (d - b) * px); pen.closePath(); pen.fillStrokeShape(node); }} />
            </Group>
          );
        })}
      </Layer>
    </Stage>
  );
}
