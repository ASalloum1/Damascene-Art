// Tajawal font registration for @react-pdf/renderer.
//
// Files live in /public/fonts/ and use Vite's configured base path — no CDN
// dependency. The hyphenation callback is disabled so
// Arabic words don't get split at unexpected points.
//
// Call registerPdfFonts() before any PDF render, as QrLabelsDocument does.

import { Font } from '@react-pdf/renderer';

let registered = false;

export function registerPdfFonts() {
  if (registered) return;
  registered = true;

  Font.register({
    family: 'Tajawal',
    fonts: [
      { src: `${import.meta.env.BASE_URL}fonts/Tajawal-Regular.ttf` },
      { src: `${import.meta.env.BASE_URL}fonts/Tajawal-Bold.ttf`, fontWeight: 'bold' },
    ],
  });

  // Don't break Arabic words for hyphenation — there is no canonical Arabic
  // hyphenation, and the default English ruleset slices words badly.
  Font.registerHyphenationCallback((word) => [word]);
}
