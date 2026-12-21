import { createContext } from 'react';

// Only the live product editor permanently deletes photos. Its form owns the decision.
export const GalleryDeleteContext = createContext(null);

// Only the Admin edit previews replace the meta row with the handle's position menu.
export const GalleryPreviewContext = createContext(null);
