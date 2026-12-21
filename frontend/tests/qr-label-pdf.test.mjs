import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

// Run from either staff app so the document uses its own renderer and bundled fonts.
const require = createRequire(join(process.cwd(), 'package.json'));
const { createServer } = require('vite');
const { createElement } = require('react');
const { renderToBuffer } = require('@react-pdf/renderer');
const { generateQrCodeImage } = require('./src/utils/qrCodeImage.js');

test('QR label PDFs retain their paper size and printable text', async (t) => {
  const vite = await createServer({
    configFile: false,
    base: `${process.cwd()}/public/`,
    resolve: { dedupe: ['react'] },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  t.after(() => { delete globalThis.document; });
  const { default: Labels } = await vite.ssrLoadModule('/src/utils/pdf/QrLabelsDocument.jsx');
  const code = 'QR-DA-057';
  const { dataUrl } = await generateQrCodeImage(code);
  for (const [format, width, height] of [['a4', 595.28, 841.89], ['thermal', 141.73, 85.04]]) {
    for (const [language, name] of [['ar', 'صندوق خشبي'], ['en', 'Wooden Box']]) {
      await t.test(`${format} ${language}`, async () => {
        // Supply the browser's :dir(rtl) result for the single product name.
        globalThis.document = { createElement: () => ({ matches: () => language === 'ar' }) };
        const labels = [{ name, price: 85.5, qr_code: code, qrImage: dataUrl, quantity: 1 }];
        const input = await renderToBuffer(createElement(Labels, { labels, format, language }));
        const box = input.toString('latin1').match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
        assert.ok(box);
        assert.deepEqual(box.slice(1).map(n => Number(Number(n).toFixed(2))), [width, height]);
        const extraction = promisify(execFile)('pdftotext', ['-', '-'], { timeout: 5000 });
        extraction.child.stdin.end(input);
        const { stdout: text } = await extraction;
        for (const value of [name, '$85.50', code]) assert.ok(text.includes(value), text);
      });
    }
  }
});
