import { createContext } from 'react';

// Only the live product editor permanently deletes photos. Its form owns the decision.
export const GalleryDeleteContext = createContext(null);
