// The site font for an app's main.jsx: `import '../../shared/fonts/tajawal.js'`.
import './tajawal.css';
// Vite's dev server refuses a file outside the app's folder (403) unless a module imports it, and a
// url() in CSS does not count. A build drops these lines: each file is written once, for the CSS.
import './tajawal-arabic-400.woff2';
import './tajawal-latin-400.woff2';
import './tajawal-arabic-500.woff2';
import './tajawal-latin-500.woff2';
import './tajawal-arabic-700.woff2';
import './tajawal-latin-700.woff2';
import './tajawal-arabic-800.woff2';
import './tajawal-latin-800.woff2';
