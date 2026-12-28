import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { decoded } from './picture';

// Every piece colours its page from the surface it lies on in its own photo: hue and chroma come from the picture's
// rim, and the theme keeps the lightness, so the text contrast never depends on the photo.
// x and y are the middle of its finest detail, which on these pieces is the inlay: crops keep the piece in view.
export type Surface = { h: number; c: number; x: number; y: number };
const known = new Map<string, Surface>();
const waiting = new Map<string, Promise<Surface>>();

function oklab(r: number, g: number, b: number) {
  const [R, G, B] = [r, g, b].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export function surfaceOf(address: string): Promise<Surface> {
  const ready = known.get(address);
  if (ready) return Promise.resolve(ready);
  const pending = waiting.get(address);
  if (pending) return pending;
  const work = (async () => {
    const image = await decoded(address, 96);
    const w = 48, h = 60, canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ink = canvas.getContext('2d', { willReadFrequently: true })!;
    ink.drawImage(image, 0, 0, w, h);
    const px = ink.getImageData(0, 0, w, h).data;
    let A = 0, B = 0, total = 0;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const rim = x < 7 || x >= w - 7 || y >= h - 12;
      if (!rim) continue;
      const i = (y * w + x) * 4, [L, a, b] = oklab(px[i], px[i + 1], px[i + 2]);
      const weight = Math.min(1, L * 1.6) * (y >= h - 12 ? 1.5 : 1);
      A += a * weight; B += b * weight; total += weight;
    }
    if (total) { A /= total; B /= total; }
    const grey = Array.from({ length: w * h }, (_, i) => (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.6 + px[i * 4 + 2] * 0.1) / 255);
    let X = 0, Y = 0, detail = 0;
    for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x, busy = (4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w]) ** 2;
      X += (x + 0.5) * busy; Y += (y + 0.5) * busy; detail += busy;
    }
    const found = { x: detail ? X / detail / w : 0.5, y: detail ? Y / detail / h : 0.5, h: Math.round((Math.atan2(B, A) * 180) / Math.PI + 360) % 360, c: Number(Math.min(0.075, Math.max(0.018, Math.hypot(A, B) * 1.15)).toFixed(3)) };
    known.set(address, found);
    return found;
  })().finally(() => waiting.delete(address));
  waiting.set(address, work);
  return work;
}

// The wall of the shop is pearl white. A ground taken from a photo is a middle tone, and its ink leans to its own hue.
const tokens = (h: number, c: number) => ({ '--h': h, '--c': c, '--l': 0.752, '--ink-h': h - 22, '--tile': "url('/surface/plaster.webp')" });
export const surfaceStyle = (surface: Surface | null) => (surface ? (tokens(surface.h, surface.c) as CSSProperties) : undefined);

export function useSurface(address: string | undefined) {
  const [found, setFound] = useState<{ address: string; surface: Surface } | null>(null);
  useEffect(() => {
    if (!address) return;
    let live = true;
    surfaceOf(address).then((surface) => { if (live) setFound({ address, surface }); }, () => { /* the default ground stays */ });
    return () => { live = false; };
  }, [address]);
  if (!address) return null;
  return known.get(address) ?? (found?.address === address ? found.surface : null);
}

/** The whole page, its header and its footer lie on this surface while the page is open. */
export function usePageSurface(surface: Surface | null) {
  const h = surface?.h, c = surface?.c;
  useLayoutEffect(() => {
    if (h === undefined || c === undefined) return;
    const { style } = document.body, all = Object.entries(tokens(h, c));
    for (const [name, value] of all) style.setProperty(name, String(value));
    return () => { for (const [name] of all) style.removeProperty(name); };
  }, [h, c]);
}
