import { createContext } from 'react';

// Branch requests retain the existing dialog. Direct edits confirm over the saved card.
export const GalleryDeleteContext = createContext(null);
export const DirectGalleryContext = createContext(false);
