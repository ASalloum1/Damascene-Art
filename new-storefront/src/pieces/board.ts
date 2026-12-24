// Where the squares of the board are in the photo (assets/board.py measured it), and the rules of the small game on it.
const H = [[152.294, -22.178, 263.701], [-9.994, -3.914, 942.196], [0.05, 0.099, 1]];
export const SIZE = { w: 1120, h: 1400 };
export type Square = { x: number; y: number };
export const same = (a: Square, b: Square) => a.x === b.x && a.y === b.y;

export function point(x: number, y: number) {
  const [X, Y, W] = H.map(([a, b, c]) => a * x + b * y + c);
  return { x: X / W, y: Y / W };
}
export const corners = ({ x, y }: Square, inset = 0.06) => [[x + inset, y + inset], [x + 1 - inset, y + inset], [x + 1 - inset, y + 1 - inset], [x + inset, y + 1 - inset]].map(([a, b]) => point(a, b));
export function place(square: Square) {
  const at = point(square.x + 0.5, square.y + 0.5), side = point(square.x + 1, square.y + 0.5), other = point(square.x, square.y + 0.5);
  return { ...at, width: Math.hypot(side.x - other.x, side.y - other.y) * 0.74 };
}

export const START = { mine: { x: 4, y: 0 }, others: [{ x: 2, y: 1 }, { x: 3, y: 0 }, { x: 3, y: 2 }, { x: 4, y: 1 }, { x: 5, y: 0 }] };
export type Game = { mine: Square; others: Square[] };

/** Straight jumps over a neighbour into the empty square behind it, as in dama. */
export function jumps({ mine, others }: Game) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([dx, dy]) => {
    const over = { x: mine.x + dx, y: mine.y + dy }, to = { x: mine.x + 2 * dx, y: mine.y + 2 * dy };
    const free = to.x >= 0 && to.x < 8 && to.y >= 0 && to.y < 4 && !others.some((one) => same(one, to));
    return free && others.some((one) => same(one, over)) ? [{ to, over }] : [];
  });
}
