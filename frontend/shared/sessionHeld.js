import { createContext } from 'react';

/** True while StaffSessionHold covers the page. A dialog then steps aside, so the cover is not hidden behind it. */
export const SessionHeldContext = createContext(false);
