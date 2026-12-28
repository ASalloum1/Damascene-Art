import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { PAPER_COLORS } from '../../shared/paperColors.mjs';

const rgb = (hex) => hex.match(/\w\w/g).map((part) => parseInt(part, 16)).join(',');

// Inspect the exported sheet. A dashed guide outside a second solid navy frame fails Q62.
export function labelCutLine(path) {
  const pdf = readFileSync(path).toString('latin1');
  const strokes = [];
  let dashed = 0;
  for (const [, stream] of pdf.matchAll(/\bstream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content;
    try {
      content = inflateSync(Buffer.from(stream, 'latin1')).toString('latin1');
    } catch {
      continue; // Uncompressed streams and image data.
    }
    for (const [, stroke] of content.matchAll(/^([\d.]+ [\d.]+ [\d.]+) SCN$/gm)) {
      strokes.push(stroke.split(' ').map(value => Math.round(Number(value) * 255)).join(','));
    }
    dashed += [...content.matchAll(/^\[[\d.]+ [\d.]+\] 0 d$/gm)].length;
  }
  return { dashed, light: strokes.includes(rgb(PAPER_COLORS['--color-line-strong'])), navy: strokes.includes(rgb(PAPER_COLORS['--color-navy'])) };
}
