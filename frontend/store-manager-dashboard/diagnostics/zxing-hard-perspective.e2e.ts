import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('diagnostic: retained hard-perspective product QR decodes exactly', async ({ app, browser }) => {
  await app.open('/store/');
  const decoded = await browser.evaluate(async () => {
    const { BrowserQRCodeReader } = await import(new URL('/store/tests/browser-modules.js', location.origin).href);
    const fixtureUrl = new URL('/store/diagnostics/fixtures/zxing-0.23.0-hard-perspective.png', location.origin);
    const response = await fetch(fixtureUrl);
    if (!response.ok) throw new Error(`Perspective fixture request failed: ${response.status}`);

    const image = new Image();
    image.src = URL.createObjectURL(await response.blob());
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return new BrowserQRCodeReader().decodeFromCanvas(canvas).getText();
  });

  expect(decoded).toBe('QR-DA-001');
});
