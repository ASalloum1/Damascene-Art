import { decoded } from '../lib/picture';

// A carving of a product, worked out from its own photo: the light and the shadow that its edges would have in the plaster.
// Nothing is drawn or invented. The result is transparent where the wall stays flat.
export type Carving = { src: string; ratio: number; dark: boolean; wide: 480 | 960 };
const WIDE = 600;
const done = new Map<string, Promise<HTMLCanvasElement>>();
let last: Promise<unknown> = Promise.resolve();

/** The mean of the square around every pixel, in two passes. */
function blur(from: Float32Array, w: number, h: number, r: number) {
  const half = new Float32Array(from.length), to = new Float32Array(from.length), n = 2 * r + 1;
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x += 1) sum += from[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x += 1) { half[row + x] = sum / n; sum += from[row + Math.min(w - 1, x + r + 1)] - from[row + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    for (let y = -r; y <= r; y += 1) sum += half[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y += 1) { to[y * w + x] = sum / n; sum += half[Math.min(h - 1, y + r + 1) * w + x] - half[Math.max(0, y - r) * w + x]; }
  }
  return to;
}

async function carve({ src, ratio, dark, wide }: Carving) {
  const photo = await decoded(src, wide);
  await new Promise((go) => { if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 400 }); else setTimeout(go, 30); });
  const w = WIDE, h = Math.round(WIDE / ratio), canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ink = canvas.getContext('2d', { willReadFrequently: true })!, scale = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
  ink.drawImage(photo, (w - photo.naturalWidth * scale) / 2, (h - photo.naturalHeight * scale) / 2, photo.naturalWidth * scale, photo.naturalHeight * scale);
  const image = ink.getImageData(0, 0, w, h), px = image.data, grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i += 1) grey[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
  const fine = blur(grey, w, h, 1), soft = blur(fine, w, h, 3), broad = blur(soft, w, h, 22);
  // The light comes from the upper left, as on the whole wall: what falls towards it is bright, what turns away is dark.
  const slope = (of: Float32Array, x: number, y: number, r: number) => of[Math.min(h - 1, y + r) * w + Math.min(w - 1, x + r)] - of[Math.max(0, y - r) * w + Math.max(0, x - r)];
  const [light, shade] = dark ? [190, 330] : [300, 215], [r, g, b] = dark ? [8, 4, 4] : [52, 34, 26];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x, k = i * 4, rim = Math.min(1, Math.min(x, w - 1 - x) / (w * 0.09), Math.min(y, h - 1 - y) / (h * 0.09));
    let v = slope(fine, x, y, 1) * 1.5 + slope(soft, x, y, 4) * 1.3 + (soft[i] - broad[i]) * 0.55;
    v = (Math.sign(v) * Math.max(0, Math.abs(v) - 0.018) * rim * rim * (3 - 2 * rim)) / (1 + Math.abs(v) * 1.1);
    const up = v > 0;
    px[k] = up ? 255 : r; px[k + 1] = up ? 250 : g; px[k + 2] = up ? 240 : b; px[k + 3] = Math.min(255, Math.abs(v) * (up ? light : shade));
  }
  ink.putImageData(image, 0, 0);
  return canvas;
}

/** One carving at a time, so a page with many orders keeps its frames. Each one is worked out once. */
export function carvingOf(of: Carving) {
  const key = `${of.dark ? 'd' : 'l'}${of.ratio.toFixed(3)} ${of.src}`, ready = done.get(key);
  if (ready) return ready;
  const work = last.then(() => carve(of));
  last = work.catch(() => done.delete(key));
  done.set(key, work);
  return work;
}
