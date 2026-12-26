import { useState } from 'react';

/**
 * Where an opened record stands in its list, and the one before and after it.
 *
 * An order that was just shipped leaves the filter «ready»: its place in the list stays, and the next one has moved
 * into it.
 */
export default function useNeighbours(rows, id) {
  const index = rows.findIndex((row) => row.id === id);
  const [place, setPlace] = useState(index);
  if (index >= 0 && index !== place) setPlace(index);
  return {
    index,
    before: index >= 0 ? rows[index - 1] : rows[place - 1],
    after: index >= 0 ? rows[index + 1] : rows[Math.max(place, 0)],
  };
}
