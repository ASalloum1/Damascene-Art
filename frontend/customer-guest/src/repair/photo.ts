import { trace, type Stroke } from '../parts/shapes';

// The customer's photo gets ready on the device: turned the right way, without the place and the camera that it was taken with, and small enough for a slow connection.
const MOST = 2000;
export type Ready = { photo: Blob; width: number; height: number };

export async function prepare(file: File): Promise<Ready> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }), scale = Math.min(1, MOST / Math.max(picture.width, picture.height));
  const width = Math.round(picture.width * scale), height = Math.round(picture.height * scale), canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ink = canvas.getContext('2d')!;
  ink.fillStyle = '#fff'; ink.fillRect(0, 0, width, height); ink.drawImage(picture, 0, 0, width, height);
  picture.close();
  return { photo: await blobOf(canvas, 'image/jpeg', 0.9), width, height };
}
const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((done, fail) => { canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('photo: the canvas gave no picture'))), type, quality); });

/** Puts everything on in its order: what the eraser took away can be painted again. In the colour that the pen has. */
export function paint(ink: CanvasRenderingContext2D, strokes: Stroke[], width: number) {
  ink.lineCap = 'round'; ink.lineJoin = 'round'; ink.fillStyle = ink.strokeStyle;
  for (const one of strokes) {
    ink.beginPath();
    if (!('r' in one)) { trace(ink, one, width); ink.fill(); continue; }
    ink.globalCompositeOperation = one.kind === 'eraser' ? 'destination-out' : 'source-over';
    drag(ink, one.at, width); ink.lineWidth = one.r * 2 * width; ink.stroke();
    ink.globalCompositeOperation = 'source-over';
  }
}
function drag(ink: CanvasRenderingContext2D, at: number[], width: number) {
  ink.moveTo(at[0] * width, at[1] * width);
  // A single touch is a point. A line to itself draws nothing (Chromium), a line of a hundredth of a pixel leaves a round mark.
  if (at.length === 2) ink.lineTo(at[0] * width + 0.01, at[1] * width);
  for (let i = 2; i < at.length; i += 2) ink.lineTo(at[i] * width, at[i + 1] * width);
}
const painted = (strokes: Stroke[], width: number, height: number) => {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ink = canvas.getContext('2d', { willReadFrequently: true })!; ink.strokeStyle = '#fff'; paint(ink, strokes, width);
  return { canvas, ink };
};
/** The broken place as a picture of its own: opaque where it was painted. */
export const placeOf = (strokes: Stroke[], width: number, height: number) => blobOf(painted(strokes, width, height).canvas, 'image/png');
/** How much of the photo is painted, from 0 to 1. */
export function share(strokes: Stroke[], ratio: number) {
  if (!strokes.length) return 0;
  const w = 240, h = Math.round(240 / ratio), px = painted(strokes, w, h).ink.getImageData(0, 0, w, h).data;
  let on = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 127) on += 1;
  return on / (w * h);
}
