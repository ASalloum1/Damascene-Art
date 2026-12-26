import { Gem } from 'lucide-react';
import { STORE_NAME } from './storeBrand.mjs';

// The old storefront draws the icon it was approved with; the staff apps show the logo (staffShell/StaffLogo.jsx).
const MARKS = { signIn: Gem, storeHeader: Gem, storeFooter: Gem };

/** The store's mark. `place` picks the drawing; the caller sets its size. */
export function StoreMark({ place, ...props }) {
  const Mark = MARKS[place];
  return <Mark {...props} aria-hidden="true" />;
}

/** The store's name on a page, alone or inside an Arabic sentence. */
export function StoreName() {
  return <bdi translate="no">{STORE_NAME}</bdi>;
}
