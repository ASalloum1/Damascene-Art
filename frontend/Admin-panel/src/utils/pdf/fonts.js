// Side-effecting font registration for @react-pdf/renderer.
//
// Tajawal is the brand Arabic typeface. Both weights ship with the app in /public/fonts/ (the same
// files as the store-manager dashboard) and load through Vite's configured base path, so the QR
// label PDFs print with no internet and under the /admin/ base (#243). Regular (400) and bold (700)
// are registered so PDF documents render Arabic glyphs without a Latin-only fallback.
//
// Idempotent: multiple imports across the bundle do not re-register.

import { Font } from '@react-pdf/renderer';

const TAJAWAL_REGULAR_URL = `${import.meta.env.BASE_URL}fonts/Tajawal-Regular.ttf`;
const TAJAWAL_BOLD_URL = `${import.meta.env.BASE_URL}fonts/Tajawal-Bold.ttf`;

let registered = false;

export function ensureFontsRegistered() {
  if (registered) return;

  Font.register({
    family: 'Tajawal',
    fonts: [
      { src: TAJAWAL_REGULAR_URL, fontWeight: 400 },
      { src: TAJAWAL_BOLD_URL, fontWeight: 700 },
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
