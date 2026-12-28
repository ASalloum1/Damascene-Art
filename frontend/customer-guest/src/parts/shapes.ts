// What a customer marks a place of a photo with, as plain geometry: the broken place of a box (src/repair) and the piece to search for (src/seek/MarkPiece.tsx). The finger, the mouse and the arrow keys all come here. Every number is a part of the photo's width, the heights too.
export type Tool = 'brush' | 'rect' | 'circle' | 'around' | 'eraser';
/** One movement of the brush or of the eraser: its half width and its points. The brush has no name: drafts from before the other tools have none either. */
export type Line = { kind?: 'eraser'; r: number; at: number[] };
/** A filled place: a rectangle by its four corners, a circle by its middle and its two half widths, a line around by its points. */
export type Shape = { kind: 'rect' | 'circle' | 'around'; at: number[] };
export type Stroke = Line | Shape;
/** What is taken hold of: one point of a shape, or the whole of it. */
export type Grip = number | 'all';
export type Point = [x: number, y: number];
/** The photo as the shapes meet it: how high it is, and one pixel of the screen. */
export type Sheet = { low: number; px: number };

/** Less than this on the screen, and it was a press or a slip: nothing stays. */
export const SLIP = 12;
/** A shape is never thinner than this on the screen, so that it can be seen and held. */
const LEAST = 24;
const between = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));
const pairs = (at: number[]) => Array.from({ length: at.length / 2 }, (_, i): Point => [at[2 * i], at[2 * i + 1]]);

/** Between two places of the finger: a rectangle from corner to corner, or a circle from side to side. */
export function shape(kind: 'rect' | 'circle', from: Point, to: Point, { low, px }: Sheet): Shape | null {
  const [a, b, c, d] = [between(from[0], 0, 1), between(from[1], 0, low), between(to[0], 0, 1), between(to[1], 0, low)], least = LEAST * px;
  if (Math.hypot(c - a, d - b) < SLIP * px) return null;
  if (kind === 'rect') {
    const [left, right] = apart(a, c, least, 1), [top, bottom] = apart(b, d, least, low);
    return { kind, at: [left, top, right, top, right, bottom, left, bottom] };
  }
  const r = between(Math.hypot(c - a, d - b) / 2, least / 2, Math.min(1, low) / 2);
  return { kind, at: [between((a + c) / 2, r, 1 - r), between((b + d) / 2, r, low - r), r, r] };
}
/** Two edges in order, never closer together than `least`, and both on the photo. */
function apart(a: number, b: number, least: number, end: number): Point {
  const size = Math.max(least, Math.abs(a - b)), start = between((a + b - size) / 2, 0, end - size);
  return [start, start + size];
}

/** The line that was drawn around a place. A press, or a line that goes around nothing, is no shape. */
export function around(at: number[], { px }: Sheet): Shape | null {
  const line = pairs(at), [x, y] = line[0], away = ([a, b]: Point) => Math.hypot(a - x, b - y);
  const far = line.reduce((best, one) => (away(one) > away(best) ? one : best)), long = away(far);
  if (long < SLIP * px) return null;
  const thick = Math.max(...line.map(([a, b]) => Math.abs((a - x) * (far[1] - y) - (b - y) * (far[0] - x)) / long));
  return thick < (SLIP * px) / 2 ? null : { kind: 'around', at };
}

/** The points that a shape is changed by. */
export function points({ kind, at }: Shape): Point[] {
  if (kind === 'rect') return pairs(at);
  if (kind === 'around') return [];
  const [x, y, rx, ry] = at;
  return [[x + rx, y], [x, y + ry], [x - rx, y], [x, y - ry]];
}
/** Left, top, right, bottom. */
function edges({ kind, at }: Shape) {
  if (kind === 'circle') { const [x, y, rx, ry] = at; return [x - rx, y - ry, x + rx, y + ry]; }
  const all = pairs(at), xs = all.map(([x]) => x), ys = all.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
/** Where to look at a step from close by: the last place of a line, the middle of a shape. */
export function middle(one: Stroke): Point {
  if ('r' in one) return [one.at.at(-2)!, one.at.at(-1)!];
  const [left, top, right, bottom] = edges(one);
  return [(left + right) / 2, (top + bottom) / 2];
}

/** The shape after one of its points, or all of it, went this far. It never leaves the photo. */
export function pull(one: Shape, grip: Grip, dx: number, dy: number, { low, px }: Sheet): Shape {
  const at = [...one.at];
  if (grip === 'all') {
    const [left, top, right, bottom] = edges(one), x = between(dx, -left, 1 - right), y = between(dy, -top, low - bottom);
    for (let i = 0; i < (one.kind === 'circle' ? 2 : at.length); i += 2) { at[i] += x; at[i + 1] += y; }
  } else if (one.kind === 'rect') {
    at[2 * grip] = between(at[2 * grip] + dx, 0, 1); at[2 * grip + 1] = between(at[2 * grip + 1] + dy, 0, low);
  } else {
    // One side of the circle goes, the side across from it stays.
    const axis = grip % 2, half = at[axis + 2], step = axis ? dy : dx, end = axis ? low : 1, least = LEAST * px;
    let first = at[axis] - half, last = at[axis] + half;
    if (grip < 2) last = between(last + step, first + least, Math.max(end, first + least)); else first = between(first + step, Math.min(0, last - least), last - least);
    at[axis] = (first + last) / 2; at[axis + 2] = (last - first) / 2;
  }
  return { ...one, at };
}

/** A frame around a piece: left, top, right, bottom. Unlike the rectangle above, its sides stay straight: a corner takes the two sides that meet there with it. */
export type Frame = [left: number, top: number, right: number, bottom: number];

/** The frame between two places of the finger, or null after a press. */
export function frame(from: Point, to: Point, sheet: Sheet): Frame | null {
  const one = shape('rect', from, to, sheet);
  return one && [one.at[0], one.at[1], one.at[4], one.at[5]];
}
/** The frame after one of its corners (from the left one above, clockwise), or all of it, went this far. The corner across from it stays, and it never leaves the photo. */
export function pullFrame([left, top, right, bottom]: Frame, grip: Grip, dx: number, dy: number, { low, px }: Sheet): Frame {
  if (grip === 'all') { const x = between(dx, -left, 1 - right), y = between(dy, -top, low - bottom); return [left + x, top + y, right + x, bottom + y]; }
  const least = LEAST * px, atLeft = grip === 0 || grip === 3, atTop = grip < 2;
  return [
    atLeft ? between(left + dx, 0, Math.max(0, right - least)) : left, atTop ? between(top + dy, 0, Math.max(0, bottom - least)) : top,
    atLeft ? right : between(right + dx, Math.min(1, left + least), 1), atTop ? bottom : between(bottom + dy, Math.min(low, top + least), low),
  ];
}
/** The same frame around another place, as near to it as the photo allows. */
export const frameAt = (one: Frame, [x, y]: Point, sheet: Sheet) => pullFrame(one, 'all', x - (one[0] + one[2]) / 2, y - (one[1] + one[3]) / 2, sheet);

/** How far an arrow key goes, or null for another key. A key that is held down goes in longer steps. */
export function arrow({ key, repeat }: { key: string; repeat: boolean }, { px }: Sheet): Point | null {
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key], by = (repeat ? 12 : 4) * px;
  return step ? [step[0] * by, step[1] * by] : null;
}

/** On which side of the line from `a` to `b` a point is. */
const side = (a: Point, b: Point, [x, y]: Point) => Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
const crossed = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/** Four corners in an order whose sides do not cross. A corner that was pulled over another one leaves no gap in the middle. */
function open(corners: Point[]) {
  const [a, b, c, d] = corners;
  if (!crossed(a, b, c, d) && !crossed(b, c, d, a)) return corners;
  const x = (a[0] + b[0] + c[0] + d[0]) / 4, y = (a[1] + b[1] + c[1] + d[1]) / 4;
  return [...corners].sort((p, q) => Math.atan2(p[1] - y, p[0] - x) - Math.atan2(q[1] - y, q[0] - x));
}

type Pen = Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'ellipse' | 'closePath'>;
/** The edge of a shape, for the paint and for the thin line around it alike. */
export function trace(pen: Pen, { kind, at }: Shape, width: number) {
  if (kind === 'circle') { const [x, y, rx, ry] = at; pen.ellipse(x * width, y * width, rx * width, ry * width, 0, 0, 2 * Math.PI); pen.closePath(); return; }
  const all = (kind === 'rect' ? open(pairs(at)) : pairs(at)).map(([x, y]): Point => [x * width, y * width]);
  if (kind === 'rect') all.forEach(([x, y], i) => { if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
  else {
    // The hand trembles: the line goes through the middle between each two of its points.
    const half = (i: number): Point => { const [a, b] = all[i % all.length], [c, d] = all[(i + 1) % all.length]; return [(a + c) / 2, (b + d) / 2]; };
    pen.moveTo(...half(0));
    for (let i = 1; i <= all.length; i += 1) pen.quadraticCurveTo(...all[i % all.length], ...half(i));
  }
  pen.closePath();
}
