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
  await Labels.loadFonts();
  const code = 'QR-DA-057';
  const { dataUrl } = await generateQrCodeImage(code);
  for (const [format, width, height] of [['a4', 595.28, 841.89], ['thermal', 141.73, 85.04]]) {
    // No «بي» or «ني» at the end of a word: the font draws the two as one shape, and pdftotext reads such a shape's
    // letters the wrong way round. On paper they are right.
    for (const [language, name] of [['ar', 'صندوق صدف'], ['en', 'Wooden Box']]) {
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
        // The store has one name in both languages (owner, 23 Dec 2026), on the sheet and on every label.
        for (const value of [name, '$85.50', code, 'Damascene Art']) assert.ok(text.includes(value), text);
        assert.doesNotMatch(text, /الفن الدمشقي/);
        // Only the A4 sheet has a header with the number of labels.
        if (format === 'a4') assert.ok(text.includes(language === 'ar' ? 'ملصق واحد' : '1 label ·'), text);
      });
    }
  }

  // Owner, 22 Dec 2026 (#375): an English label prints English names, and the saved Arabic
  // name where there is none. An Arabic label always prints the Arabic names.
  await t.test('names follow the label language', async () => {
    const tray = { name: 'صينية نحاس', english_name: 'Copper Tray', categoryName: 'نحاسيات', category: { name: 'نحاسيات' }, category_english_name: 'Copperware' };
    const untranslated = { name: 'علبة صدف', english_name: null, category: { name: 'خشبيات' }, category_english_name: null };
    const print = async (product, language, format = 'a4') => {
      globalThis.document = { createElement: () => {
        const probe = { matches: () => /\p{Script=Arabic}/u.test(probe.textContent ?? '') };
        return probe;
      } };
      const labels = [{ ...product, price: 85.5, qr_code: code, qrImage: dataUrl, quantity: 1 }];
      const extraction = promisify(execFile)('pdftotext', ['-', '-'], { timeout: 5000 });
      extraction.child.stdin.end(await renderToBuffer(createElement(Labels, { labels, format, language })));
      return (await extraction).stdout;
    };
    const english = await print(tray, 'en');
    for (const value of ['Copper Tray', 'Copperware']) assert.ok(english.includes(value), english);
    assert.doesNotMatch(english, /\p{Script=Arabic}/u);
    const arabic = await print(tray, 'ar');
    for (const value of ['صينية نحاس', 'نحاسيات']) assert.ok(arabic.includes(value), arabic);
    assert.doesNotMatch(arabic, /Copper/);
    const fallback = await print(untranslated, 'en');
    for (const value of ['علبة صدف', 'خشبيات']) assert.ok(fallback.includes(value), fallback);
    // Owner, 27 Dec 2026 (#404): the small label leaves the category out, so that its name can be larger.
    const small = await print(tray, 'en', 'thermal');
    assert.ok(small.includes('Copper Tray'), small);
    assert.doesNotMatch(small, /Copperware/);
  });

  // The store's name beside it always has the same size, 38 of the label's units, so the heights of the words tell the name's.
  await t.test('a thermal label prints the name as large as its three lines allow', async () => {
    globalThis.document = { createElement: () => ({ matches: () => false }) };
    const print = async (name) => {
      const labels = [{ name, price: 85.5, qr_code: code, qrImage: dataUrl, quantity: 1 }];
      const extraction = promisify(execFile)('pdftotext', ['-bbox', '-', '-'], { timeout: 5000 });
      extraction.child.stdin.end(await renderToBuffer(createElement(Labels, { labels, format: 'thermal', language: 'en' })));
      const words = [...(await extraction).stdout.matchAll(/yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([^<]+)</g)]
        .map(([, top, bottom, text]) => ({ text, height: bottom - top }));
      const brand = words.findIndex(({ text }) => text === 'Damascene');
      const first = words.findIndex(({ text }) => text === name.split(' ')[0]);
      return { size: Math.round(words[first].height / words[brand].height * 38), text: words.map(({ text }) => text).join(' ') };
    };
    assert.equal((await print('Wooden Box')).size, 56);
    const long = 'Large Backgammon Table Inlaid with Polished Shell';
    const smaller = await print(long);
    assert.ok(smaller.size < 56 && smaller.size >= 48, `${smaller.size}`);
    assert.ok(smaller.text.includes(long), smaller.text);
    const tooLong = await print(`${long} and Aged Natural Wood`);
    assert.equal(tooLong.size, 48);
    assert.match(tooLong.text, /…/);
  });

  await t.test('a4 with a second page', async () => {
    globalThis.document = { createElement: () => ({ matches: () => false }) };
    // An A4 sheet holds 21 labels, so 22 give a full first page and one label on page 2.
    const labels = [{ name: 'Wooden Box', price: 85.5, qr_code: code, qrImage: dataUrl, quantity: 22 }];
    const input = await renderToBuffer(createElement(Labels, { labels, format: 'a4', language: 'en' }));
    const boxes = [...input.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
      .map((box) => box.slice(1).map((n) => Number(Number(n).toFixed(2))));
    assert.deepEqual(boxes, [[595.28, 841.89], [595.28, 841.89]]);
    const extraction = promisify(execFile)('pdftotext', ['-f', '2', '-l', '2', '-', '-'], { timeout: 5000 });
    extraction.child.stdin.end(input);
    const { stdout: second } = await extraction;
    for (const value of ['Wooden Box', '$85.50', code]) assert.equal(second.split(value).length - 1, 1, second);
  });
});
