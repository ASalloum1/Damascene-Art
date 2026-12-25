import type { SyntheticEvent } from 'react';

/** For `onError` of a small photo that stands beside a product's name: an order keeps the address its photo had then, and the file can be gone. */
export const hideBroken = (event: SyntheticEvent<HTMLImageElement>) => { event.currentTarget.hidden = true; };
