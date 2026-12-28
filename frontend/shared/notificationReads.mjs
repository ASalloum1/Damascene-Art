// What was read in this window, against what the server said. An answer that left the server before a press does not know
// about it, and one that left after it does; so each press and each answer carries its turn (`tick`), and the later wins.

export const NO_READS = { tick: 0, all: 0, one: new Map() };

/** After one notification was read. */
export const readOne = (reads, id) => ({ ...reads, tick: reads.tick + 1, one: new Map(reads.one).set(id, reads.tick + 1) });

/** After all of them were read. */
export const readAll = (reads) => ({ ...reads, tick: reads.tick + 1, all: reads.tick + 1 });

/** @param {{ id: number, read: boolean, tick: number }} row — with the turn at which it was asked for */
export const isRead = (reads, row) => row.read || reads.all > row.tick || (reads.one.get(row.id) ?? 0) > row.tick;

/** How many are left of the `unread` that an answer counted. */
export function unreadLeft(reads, { unread, tick }) {
  if (reads.all > tick) return 0;
  return Math.max(0, unread - [...reads.one.values()].filter((turn) => turn > tick).length);
}

/** The rows of several answers as one list, the latest first. The same notification in two of them is taken from the later answer. */
export function mergeRows(...lists) {
  const byId = new Map();
  for (const row of lists.flat()) {
    if (!byId.has(row.id) || byId.get(row.id).tick < row.tick) byId.set(row.id, row);
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || b.id - a.id);
}
