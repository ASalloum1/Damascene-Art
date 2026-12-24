import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('real video decoding rearms after absence and switches codes while pending', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    localStorage.setItem('damascene-phone-scanner-token', 'test-token');
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    navigator.vibrate = () => { document.documentElement.dataset.pulses = String(Number(document.documentElement.dataset.pulses || 0) + 1); return true; };
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const cameraRequests = JSON.parse(document.documentElement.dataset.cameraRequests || '[]');
      cameraRequests.push(constraints);
      document.documentElement.dataset.cameraRequests = JSON.stringify(cameraRequests);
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
      draw();
      const stream = canvas.captureStream(20);
      const track = stream.getVideoTracks()[0];
      const getSettings = track.getSettings.bind(track);
      track.getSettings = () => ({ ...getSettings(), deviceId: 'test-rear-camera', facingMode: 'environment' });
      return stream;
    };
  });
  const requests: { request_id: string; code: string }[] = [];
  await browser.route('**/api/pos/phone/heartbeat', async (route) => route.fulfill({ status: 200, json: { label: 'Phone', store_name: 'Branch', ready: true } }));
  await browser.route('**/api/pos/phone/scans**', async (route) => {
    if (route.request.method === 'POST') {
      requests.push(JSON.parse(route.request.postData || '{}'));
      if (requests.length === 5) await route.fulfill({ status: 409, json: { message: 'POS is not ready.' } });
      else await route.fulfill({ status: 202, json: { scan_id: requests.length } });
    } else {
      const id = route.request.url.split('/').pop();
      const index = requests.findIndex((item) => item.request_id === id);
      await route.fulfill({ status: 200, json: index === 5 ? { status: 'completed', result: { outcome: 'stock_limit', name: 'Mosaic Mirror', quantity: 3 } } : { status: 'pending' } });
    }
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('heading', 'Phone')).toBeVisible();
  await expect.poll(() => requests.length, { timeout: 15000 }).toBe(1);
  expect(await browser.evaluate(() => JSON.parse(document.documentElement.dataset.cameraRequests || '[]')[0])).toEqual({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
  expect(await browser.evaluate(() => JSON.parse(localStorage.getItem('damascene.phone-camera.v1') || 'null'))).toEqual({ version: 1, deviceId: 'test-rear-camera' });
  await screen.getByRole('button', 'Pause camera').tap();
  await screen.getByRole('group', 'Camera released').getByRole('button', 'Resume Scanning').tap();
  await expect.poll(() => browser.evaluate(() => JSON.parse(document.documentElement.dataset.cameraRequests || '[]').length)).toBe(2);
  expect(await browser.evaluate(() => JSON.parse(document.documentElement.dataset.cameraRequests || '[]')[1])).toEqual({ video: { deviceId: { exact: 'test-rear-camera' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(requests.length).toBe(1);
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
  await expect(screen.getByRole('alert')).toContainText('Laptop POS is not ready');
  await expect(screen.getByRole('list', 'Recent scans from this phone')).toContainText('Laptop not ready');
  await new Promise((resolve) => setTimeout(resolve, 1800)); expect(requests.length).toBe(5);
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'a'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(6);
  await expect(screen.getByRole('status').getByText('Branch stock limit reached')).toBeVisible({ timeout: 10000 });
  await app.screenshot('stock-limit-proposal');
  await new Promise((resolve) => setTimeout(resolve, 1800)); expect(requests.length).toBe(6);
  expect(await browser.evaluate(() => Number(document.documentElement.dataset.pulses || 0))).toBe(0);
  await expect(screen.getByRole('alert')).toContainText('Mosaic Mirror');
  await browser.evaluate(() => { document.documentElement.dataset.feed = 'b'; });
  await expect.poll(() => requests.length, { timeout: 10000 }).toBe(7);
  await expect(screen.getByRole('alert')).toBeHidden();
  expect(await browser.evaluate(() => JSON.parse(document.documentElement.dataset.cameraRequests || '[]').length)).toBe(2);
});

test('late camera acquisition is released after backgrounding or unpairing', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    localStorage.setItem('damascene-phone-scanner-token', 'test-token');
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      const stream = canvas.captureStream(20);
      Object.assign(window, { resolveCamera: () => resolve(stream), pendingTrack: stream.getVideoTracks()[0] });
      document.documentElement.dataset.cameraPending = 'yes';
    });
  });
  await browser.route('**/api/pos/phone/heartbeat', async (route) => route.fulfill({ status: 200, json: { label: 'Phone', store_name: 'Branch', ready: true } }));
  await browser.route('**/api/pos/phone', async (route) => route.fulfill({ status: 204 }));
  await app.open('/store/phone-scanner');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.cameraPending)).toBe('yes');
  await browser.evaluate(() => { window.dispatchEvent(new Event('pagehide')); (window as any).resolveCamera(); });
  await expect.poll(() => browser.evaluate(() => (window as any).pendingTrack.readyState)).toBe('ended');
  await browser.evaluate(() => { document.documentElement.dataset.cameraPending = ''; });
  await screen.getByRole('group', 'Camera released').getByRole('button', 'Resume Scanning').tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.cameraPending)).toBe('yes');
  await screen.getByRole('button', 'End pairing').tap();
  await screen.getByRole('dialog', 'End pairing').getByRole('button', 'Confirm end pairing').tap();
  await browser.evaluate(() => { (window as any).resolveCamera(); });
  await expect.poll(() => browser.evaluate(() => (window as any).pendingTrack.readyState)).toBe('ended');
});

// #243: after a 401 the phone forgets its pairing and asks for a new pairing QR, and the
// «الربط غير متاح» notice from a failed heartbeat clears once a later heartbeat succeeds.
test('the phone returns to pairing after a 401 and clears the unavailable notice after a success', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    localStorage.setItem('damascene-phone-scanner-token', 'test-token');
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    // The camera stays pending: this test is about the pairing, not scanning.
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  let heartbeat = 200;
  await browser.route('**/api/pos/phone/heartbeat', async (route) => {
    if (heartbeat === 200) await route.fulfill({ status: 200, json: { label: 'Phone', store_name: 'Branch', ready: true } });
    else await route.fulfill({ status: heartbeat, json: { message: heartbeat === 401 ? 'Unauthenticated.' : 'Service Unavailable' } });
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('button', 'إنهاء الربط')).toBeVisible({ timeout: 10_000 });

  heartbeat = 503;
  const unavailable = screen.getByText('الربط غير متاح حالياً.', { exact: true });
  await expect(unavailable).toBeVisible({ timeout: 10_000 });
  heartbeat = 200;
  await expect.soft(unavailable).toBeHidden({ timeout: 10_000 });

  heartbeat = 401;
  await expect(screen.getByRole('heading', 'الهاتف غير مقترن حالياً')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('button', 'إنهاء الربط')).toBeHidden();
  expect(await browser.evaluate(() => localStorage.getItem('damascene-phone-scanner-token'))).toBeNull();
});

// #243: a QR code that is not a Damascene Art label gets the warning the desktop camera
// (PosCameraScannerModal) shows, and sends no scan.
test('a QR code that is not a store label shows the desktop camera warning on the phone', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    localStorage.setItem('damascene-phone-scanner-token', 'test-token');
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    navigator.mediaDevices.getUserMedia = async () => {
      const { generateQrCodeImage } = await import('/store/src/utils/qrCodeImage.js');
      const images = await Promise.all(['https://example.com/menu', 'QR-DA-001'].map(async (code) => {
        const image = new Image(); image.src = (await generateQrCodeImage(code)).dataUrl; await image.decode(); return image;
      }));
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      const draw = () => {
        ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 640, 480);
        ctx.drawImage(images[document.documentElement.dataset.feed === 'store' ? 1 : 0], 100, 20);
        requestAnimationFrame(draw);
      };
      draw();
      return canvas.captureStream(20);
    };
  });
  const scans: { request_id: string; code: string }[] = [];
  await browser.route('**/api/pos/phone/heartbeat', async (route) => route.fulfill({ status: 200, json: { label: 'Phone', store_name: 'Branch', ready: true } }));
  await browser.route('**/api/pos/phone/scans**', async (route) => {
    if (route.request.method === 'POST') {
      scans.push(JSON.parse(route.request.postData || '{}'));
      await route.fulfill({ status: 202, json: { scan_id: scans.length } });
    } else {
      await route.fulfill({ status: 200, json: { status: 'completed', result: { outcome: 'added', name: 'Mosaic Mirror', quantity: 1 } } });
    }
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('button', 'إنهاء الربط')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('status')).toHaveText('هذا الرمز ليس ملصق منتج من Damascene Art.', { timeout: 15_000 });
  expect(scans).toHaveLength(0);

  await browser.evaluate(() => { document.documentElement.dataset.feed = 'store'; });
  await expect.poll(() => scans.length, { timeout: 10_000 }).toBe(1);
  expect(scans[0].code).toBe('QR-DA-001');
  await expect(screen.getByRole('status')).toContainText('تمت الإضافة: Mosaic Mirror', { timeout: 10_000 });
  await expect(screen.getByRole('status')).toContainText('الكمية في فاتورة اللابتوب: 1 (QR-DA-001)');
  const recent = screen.getByRole('list', 'آخر المسوحات من هذا الهاتف');
  await expect(recent.getByRole('listitem')).toHaveCount(1);
  await expect(recent).toContainText('Mosaic Mirror');
  await expect(recent).toContainText('الكمية 1');
});
