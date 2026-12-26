// Side-effecting font registration for @react-pdf/renderer.
//
// IBM Plex Sans Arabic is the staff apps' typeface (#404). A PDF needs whole TTF files, so two weights ship with the app
// in /public/fonts/ (the same files as the store-manager dashboard; licence: shared/fonts/plex-arabic-OFL.txt) and load
// through Vite's configured base path, so the QR label PDFs print with no internet and under the /admin/ base (#243).
//
// Idempotent: multiple imports across the bundle do not re-register.

import { Font } from '@react-pdf/renderer';

const MEDIUM_URL = `${import.meta.env.BASE_URL}fonts/IBMPlexSansArabic-Medium.ttf`;
const SEMIBOLD_URL = `${import.meta.env.BASE_URL}fonts/IBMPlexSansArabic-SemiBold.ttf`;

let registered = false;

export function ensureFontsRegistered() {
  if (registered) return;

  Font.register({
    family: 'IBM Plex Sans Arabic',
    fonts: [
      { src: MEDIUM_URL, fontWeight: 500 },
      { src: SEMIBOLD_URL, fontWeight: 600 },
    ],
  });

  // @react-pdf's hyphenation engine assumes Latin word boundaries and breaks
  // Arabic ligatures. Disable it by returning the word as a single chunk.
  Font.registerHyphenationCallback((word) => [word]);

  registered = true;
}

// Auto-register on import for ergonomic use: any module that imports a PDF
// document or this file will trigger registration once.
ensureFontsRegistered();
