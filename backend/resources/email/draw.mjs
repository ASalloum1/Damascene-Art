// Draws the inlay pattern of the store's emails: `node backend/resources/email/draw.mjs`. Gmail
// removes inline SVG, so the pattern travels as a PNG. It is the staff sign-in page's own component in
// the colours of App\Support\EmailColors; run this again when either changes. Needs the packages of
// frontend/customer-guest, Google Chrome and ImageMagick.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const storefront = path.resolve(here, '../../../frontend/customer-guest');
const require = createRequire(path.join(storefront, 'package.json'));
const { createServer } = await import(require.resolve('vite'));
const { chromium } = require('playwright-core');
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const colors = readFileSync(path.join(here, '../../app/Support/EmailColors.php'), 'utf8');
const color = (name) => colors.match(new RegExp(`const ${name} = '(#[0-9A-F]{6})'`))[1];
const [navy, gold] = [color('NAVY'), color('GOLD')];

const temporary = mkdtempSync(path.join(tmpdir(), 'email-pattern-'));
const vite = await createServer({ root: storefront, configFile: false, cacheDir: path.join(temporary, 'vite'), appType: 'custom', logLevel: 'error', server: { middlewareMode: true, ws: false }, resolve: { dedupe: ['react'] }, optimizeDeps: { noDiscovery: true } });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const { InlayPattern } = await vite.ssrLoadModule(path.resolve(here, '../../../frontend/shared/staffLogin/InlayPattern.jsx'));
  const page = await browser.newPage({ viewport: { width: 600, height: 200 }, deviceScaleFactor: 2 });
  // One row of whole stars between two gold lines, like the inlay border of a box. As wide as an
  // email and drawn at twice its size. The sign-in page draws a star 40 px wide too.
  await page.setContent(`<style>
    body { margin: 0; background: ${navy}; }
    div { position: relative; width: 600px; height: 40px; overflow: hidden; }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; color: ${gold}; opacity: 0.8; }
    div::after { content: ''; position: absolute; inset: 0; border-block: 1.5px solid ${gold}; }
  </style><div>${renderToStaticMarkup(createElement(InlayPattern))}</div>`);
  const drawn = path.join(temporary, 'pattern.png');
  await page.locator('div').screenshot({ path: drawn });
  execFileSync('magick', [drawn, '-dither', 'None', '-colors', '48', '-strip', `PNG8:${path.join(here, 'pattern.png')}`]);
} finally {
  await browser.close();
  await vite.close();
  rmSync(temporary, { recursive: true, force: true });
}
