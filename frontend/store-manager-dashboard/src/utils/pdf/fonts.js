// IBM Plex Sans Arabic for @react-pdf/renderer: the staff apps' typeface (#404), as the whole TTF files that a PDF needs.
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
    family: 'IBM Plex Sans Arabic',
    fonts: [
      { src: `${import.meta.env.BASE_URL}fonts/IBMPlexSansArabic-Medium.ttf`, fontWeight: 500 },
      { src: `${import.meta.env.BASE_URL}fonts/IBMPlexSansArabic-SemiBold.ttf`, fontWeight: 600 },
    ],
  });

  // Don't break Arabic words for hyphenation — there is no canonical Arabic
  // hyphenation, and the default English ruleset slices words badly.
  Font.registerHyphenationCallback((word) => [word]);
}
