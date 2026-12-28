export type Peg = { x: number; y: number };

/** The pegs that hang on one string: a sheet that stands clearly lower than the one before it begins the next string. */
export function rowsOf(pegs: Peg[], apart = 40): Peg[][] {
  const rows: Peg[][] = [];
  for (const peg of pegs) {
    const row = rows.at(-1);
    if (row && Math.abs(peg.y - row[0].y) < apart) row.push(peg); else rows.push([peg]);
  }
  return rows;
}

const at = (peg: Peg) => `${Math.round(peg.x * 10) / 10} ${Math.round(peg.y * 10) / 10}`;

/** Where a string is fixed, and how far above the peg beside it. */
export type End = { x: number; above: number };

/** The way of a string from its left end to its right one: held by every peg, and hanging between them. */
export function stringThrough(row: Peg[], left: End, right: End): string {
  const pegs = [...row].sort((a, b) => a.x - b.x), first = pegs[0], last = pegs.at(-1)!;
  const way = [{ x: left.x, y: first.y - left.above }, ...pegs, { x: right.x, y: last.y - right.above }];
  return way.slice(1).reduce((path, to, i) => {
    const from = way[i], outside = i === 0 || i === pegs.length;
    return `${path}Q${at({ x: (from.x + to.x) / 2, y: Math.max(from.y, to.y) + (outside ? 8 : 22) })} ${at(to)}`;
  }, `M${at(way[0])}`);
}
