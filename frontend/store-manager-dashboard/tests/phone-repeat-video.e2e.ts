import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('real video decoding rearms after absence and switches codes while pending', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    localStorage.setItem('damascene-phone-scanner-token', 'test-token');
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    navigator.vibrate = () => { document.documentElement.dataset.pulses = String(Number(document.documentElement.dataset.pulses || 0) + 1); return true; };
    navigator.mediaDevices.getUserMedia = async () => {
      const { generateQrCodeImage } = await import('/store/src/utils/qrCodeImage.js');
      const images = await Promise.all(['QR-DA-001', 'QR-DA-009'].map(async (code) => {
        const image = new Image(); image.src = (await generateQrCodeImage(code)).dataUrl; await image.decode(); return image;
      }));
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      const draw = () => {
        ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 640, 480);
        const mode = document.documentElement.dataset.feed || 'a';
        if (mode !== 'blank') ctx.drawImage(images[mode === 'b' ? 1 : 0], 140, 60);
        requestAnimationFrame(draw);
      };
      draw(); return canvas.captureStream(20);
    };
  });
  const requests: { request_id: string; code: string }[] = [];
  await browser.route('**/api/pos/phone/heartbeat', async (route) => route.fulfill({ status: 200, json: { label: 'Phone', store_name: 'Branch', ready: true } }));
  await browser.route('**/api/pos/phone/scans**', async (route) => {
    if (route.request.method === 'POST') {
      requests.push(JSON.parse(route.request.postData || '{}'));
      if (requests.length === 5) await route.fulfill({ status: 409, json: { message: 'Not ready' } });
      else await route.fulfill({ status: 202, json: { scan_id: requests.length } });
    } else {
      const id = route.request.url.split('/').pop();
      const index = requests.findIndex((item) => item.request_id === id);
      await route.fulfill({ status: 200, json: index === 5 ? { status: 'completed', result: { outcome: 'stock_limit', name: 'Mosaic Mirror' } } : { status: 'pending' } });
    }
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('heading', 'Phone')).toBeVisible();
  await expect.poll(() => requests.length, { timeout: 15000 }).toBe(1);
  await new Promise((resolve) => setTimeout(resolve, 2500)); expect(requests.length).toBe(1);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'blank'; });
  await new Promise((resolve) => setTimeout(resolve, 600));
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'a'; });
  await new Promise((resolve) => setTimeout(resolve, 1200)); expect(requests.length).toBe(1);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'blank'; });
  await new Promise((resolve) => setTimeout(resolve, 2500));
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'a'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(2);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'b'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(3);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'a'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(4);
  expect(requests.map((item) => item.code)).toEqual(['QR-DA-001', 'QR-DA-001', 'QR-DA-009', 'QR-DA-001']);
  expect(new Set(requests.map((item) => item.request_id)).size).toBe(4);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'b'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(5);
  await new Promise((resolve) => setTimeout(resolve, 1800)); expect(requests.length).toBe(5);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'a'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(6);
  await expect(screen.getByText('The available stock limit has been reached.')).toBeVisible({ timeout: 10000 });
  await app.screenshot('stock-limit-proposal');
  await new Promise((resolve) => setTimeout(resolve, 1800)); expect(requests.length).toBe(6);
  expect(await browser.evaluate(() => Number(document.documentElement.dataset.pulses || 0))).toBe(0);
  await expect(screen.getByRole('alert')).toContainText('Mosaic Mirror');
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'b'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(7);
  await expect(screen.getByRole('alert')).toBeHidden();
});
