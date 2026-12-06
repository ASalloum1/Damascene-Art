import { writeFileSync, mkdirSync } from 'node:fs';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('fixed origin synthetic pairing QR corpus', { session: 'store-manager' }, async ({ app, browser }) => {
  await app.open('/store/');
  const failures = await browser.evaluate(async () => {
    const { generateQrCodeImage } = await import(new URL('src/utils/qrCodeImage.js', document.baseURI).href);
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    const reader = new BrowserQRCodeReader();
    const failures = [];
    for (let i = 0; i < 40; i++) {
      const secret = Array.from({ length: 64 }, (_, j) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[(i * 17 + j * j * 7 + j * 13) % 62]).join('');
      const value = `http://127.0.0.1:39883/store/phone-scanner#${secret}`;
      const generated = await generateQrCodeImage(value, { pixelsPerModule: 2 });
      const image = new Image(); image.src = generated.dataUrl; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 176;
      canvas.getContext('2d').drawImage(image, 0, 0, 176, 176);
      try { if (reader.decodeFromCanvas(canvas).getText() !== value) throw new Error('Mismatch'); }
      catch (error) { failures.push({ index: i, error: error.name, sourceWidth: image.naturalWidth, modules: generated.moduleCount, quietZone: generated.quietZoneModules, png: canvas.toDataURL('image/png') }); }
    }
    return failures;
  });
  const dir = '/tmp/damascene-109-patched-39883'; mkdirSync(dir, { recursive: true });
  for (const { index, png } of failures) writeFileSync(`${dir}/case-${index}.png`, Buffer.from(png.split(',')[1], 'base64'));
  const summary = failures.map(({ png, ...item }) => item);
  writeFileSync(`${dir}/results.json`, JSON.stringify({ origin: 'http://127.0.0.1:39883', canvas: 176, failures: summary }, null, 2));
  expect(summary).toEqual([]);
});
