import type { SyntheticEvent } from 'react';

/** For `onError` of a small photo that stands beside a product's name: an order keeps the address its photo had then, and the file can be gone. */
export const hideBroken = (event: SyntheticEvent<HTMLImageElement>) => { event.currentTarget.hidden = true; };

// The server keeps smaller copies beside a product photo: `0.jpg` with `0-96.webp`, `0-480.webp` and `0-960.webp`. Where they are missing, the photo itself comes.
const PRODUCT = /^\/storage\/product-images\/.+\.(?:jpe?g|png|webp)$/i;
export const photoAt = (address: string, width: 96 | 480 | 960) => (PRODUCT.test(address) ? address.replace(/\.\w+$/, `-${width}.webp`) : address);

/** The copy failed: the photo itself is tried. False when that was it. */
export const triedWhole = ({ currentTarget: image }: SyntheticEvent<HTMLImageElement>) => { if (!image.srcset) return false; image.srcset = ''; return true; };
/** For an `<img>` of a product photo: the browser takes the copy that fits. `sizes`: how wide it stands on the page. */
export const photoProps = (address: string, sizes: string, onGone?: (event: SyntheticEvent<HTMLImageElement>) => void) => ({
  src: address, ...(PRODUCT.test(address) && { srcSet: `${photoAt(address, 480)} 480w, ${photoAt(address, 960)} 960w, ${address} 1400w`, sizes }),
  onError: (event: SyntheticEvent<HTMLImageElement>) => { if (!triedWhole(event)) onGone?.(event); },
});

/** A photo for a canvas: the copy, or the photo itself. */
export async function decoded(address: string, width: 96 | 480 | 960) {
  for (const src of new Set([photoAt(address, width), address])) {
    const image = new Image();
    image.src = src;
    try { await image.decode(); return image; } catch (error) { if (src === address) throw error; }
  }
  throw new Error('picture: no address');
}
