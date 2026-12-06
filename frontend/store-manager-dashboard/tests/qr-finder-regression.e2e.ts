import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('finder patch preserves product, rotation, blur and blank controls', { session: 'store-manager' }, async ({ app, browser }) => {
  await app.open('/store/');
  const outcomes = await browser.evaluate(async () => {
    const { generateQrCodeImage } = await import(new URL('src/utils/qrCodeImage.js', document.baseURI).href);
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    const reader = new BrowserQRCodeReader();
    const cases = [
      { value: 'QR-DA-001', angle: 0 },
      { value: 'QR-DA-009', angle: 0.18 },
      { value: 'https://example.test/store/phone-scanner#' + 'aB7'.repeat(30), angle: -0.14 },
      { value: 'https://example.test/store/phone-scanner#' + 'Q9x'.repeat(45), angle: 0 },
    ];
    const result = [];
    for (const item of cases) {
      const image = new Image(); image.src = (await generateQrCodeImage(item.value, { pixelsPerModule: 4 })).dataUrl; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 440;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 440, 440); ctx.translate(220, 220); ctx.rotate(item.angle); ctx.drawImage(image, -image.width / 2, -image.height / 2);
      try { result.push(reader.decodeFromCanvas(canvas).getText() === item.value); } catch { result.push(false); }
    }
    const product = new Image(); product.src = (await generateQrCodeImage('QR-DA-001', { pixelsPerModule: 6 })).dataUrl; await product.decode();
    const blurred = document.createElement('canvas'); blurred.width = blurred.height = 440;
    const blurredContext = blurred.getContext('2d'); blurredContext.fillStyle = 'white'; blurredContext.fillRect(0, 0, 440, 440);
    blurredContext.filter = 'blur(0.6px)'; blurredContext.drawImage(product, 100, 100);
    try { result.push(reader.decodeFromCanvas(blurred).getText() === 'QR-DA-001'); } catch { result.push(false); }
    const blank = document.createElement('canvas'); blank.width = blank.height = 200; const ctx = blank.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 200, 200);
    try { reader.decodeFromCanvas(blank); result.push(false); } catch (error) { result.push(error.name === 'NotFoundException'); }
    return result;
  });
  expect(outcomes).toEqual([true, true, true, true, true, true]);
});
