import type { Frame } from '../parts/shapes';

/** The service looks at no more than this on a side (ai-services/visual-search/app/core/image_loading.py). */
const MOST = 1280;

/** The place inside the frame, cut out of the photo at its own size and not at the size it is shown. A photo that was taken sideways is cut as it is seen. */
export async function cutOut(photo: HTMLImageElement, [left, top, right, bottom]: Frame): Promise<File> {
  const all = photo.naturalWidth, width = Math.max(1, (right - left) * all), height = Math.max(1, (bottom - top) * all), scale = Math.min(1, MOST / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
  const ink = canvas.getContext('2d')!;
  // A JPEG has no clear places: they would become black.
  ink.fillStyle = '#fff'; ink.fillRect(0, 0, canvas.width, canvas.height); ink.imageSmoothingQuality = 'high';
  ink.drawImage(photo, left * all, top * all, width, height, 0, 0, canvas.width, canvas.height);
  const cut = await new Promise<Blob | null>((done) => { canvas.toBlob(done, 'image/jpeg', 0.92); });
  if (!cut) throw new Error('cutOut: the canvas gave no picture');
  return new File([cut], 'piece.jpg', { type: 'image/jpeg' });
}
