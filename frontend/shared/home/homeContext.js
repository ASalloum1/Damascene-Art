import { createContext, use } from 'react';

/** What every part of a home needs: `lang`, `t(ar, en)`, `now` (the server's clock), `open(page, options)` and `imageUrl(path)`. */
export const HomeContext = createContext(null);
export const useHome = () => use(HomeContext);
