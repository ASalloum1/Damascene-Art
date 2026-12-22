// Draws the inlay pattern of the store's emails: `node backend/resources/email/draw.mjs`. Gmail
// removes inline SVG, so the pattern travels as a PNG. It is the storefront's own component in the
// colours of App\Support\EmailColors; run this again when either changes. Needs the packages of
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

// Each is as wide as an email and drawn at twice its size. The edges are navy, like the cell around
// it. `tile` is the width of one star; the storefront draws it 40 px wide.
const PICTURES = [
  // Design D: a narrow row of whole stars between two lines, like the inlay border of a box.
  { name: 'pattern-d', height: 40, tile: 40, opacity: 0.8, fade: 'none', edge: `1.5px solid ${gold}` },
  // Design E: the sign-in panel's lattice, fading down into the navy the name is written on.
  { name: 'pattern-e', height: 140, tile: 50, opacity: 0.5, fade: `linear-gradient(to top, ${navy} 4%, transparent 75%)` },
  // Design F: the same row with larger stars.
  { name: 'pattern-f', height: 60, tile: 60, opacity: 0.75, fade: 'none', edge: `1.5px solid ${gold}` },
];

const temporary = mkdtempSync(path.join(tmpdir(), 'email-pattern-'));
const vite = await createServer({ root: storefront, configFile: false, cacheDir: path.join(temporary, 'vite'), appType: 'custom', logLevel: 'error', server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const { InlayPattern } = await vite.ssrLoadModule('/src/pages/customerAccount/login/InlayPattern.jsx');
  const page = await browser.newPage({ viewport: { width: 600, height: 200 }, deviceScaleFactor: 2 });
  for (const { name, height, tile, opacity, fade, edge = 'none' } of PICTURES) {
    await page.setContent(`<style>
      body { margin: 0; background: ${navy}; }
      div { position: relative; width: 600px; height: ${height}px; overflow: hidden; }
      svg { position: absolute; inset: 0; width: 100%; height: 100%; zoom: ${tile / 40}; color: ${gold}; opacity: ${opacity}; }
      div::after { content: ''; position: absolute; inset: 0; background: ${fade}; border-block: ${edge}; }
    </style><div>${renderToStaticMarkup(createElement(InlayPattern))}</div>`);
    const drawn = path.join(temporary, `${name}.png`);
    await page.locator('div').screenshot({ path: drawn });
    execFileSync('magick', [drawn, '-dither', 'None', '-colors', '48', '-strip', `PNG8:${path.join(here, `${name}.png`)}`]);
  }
} finally {
  await browser.close();
  await vite.close();
  rmSync(temporary, { recursive: true, force: true });
}
