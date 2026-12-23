import { Box, Gem } from 'lucide-react';
import { STORE_NAME } from './storeBrand.mjs';

// The store has no logo file yet, so each place draws the icon it was approved with.
const MARKS = { sidebar: Box, signIn: Gem, storeHeader: Gem, storeFooter: Gem };

/** The store's mark. `place` picks the drawing; the caller sets its size. */
export function StoreMark({ place, ...props }) {
  const Mark = MARKS[place];
  return <Mark {...props} aria-hidden="true" />;
}

/** The store's name on a page, alone or inside an Arabic sentence. */
export function StoreName() {
  return <bdi translate="no">{STORE_NAME}</bdi>;
}
