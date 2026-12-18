import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { staffXsrfToken } from './support/staffSignIn';

test('a paired phone scan reaches the ready POS and stops during review', { session: 'store-manager', requires: ['browser'] }, async ({ app, screen, browser }) => {
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.reload();
  await openFromRail(screen, 'Point of Sale');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'In-Store Sale (POS)')).toBeVisible();
  const pairingResponse = browser.waitForResponse('**/api/store-manager/pos/pairing-codes');
  await main.getByRole('button', 'Pair phone scanner').tap();
  const pairing = await (await pairingResponse).json();
  await expect(screen.getByRole('dialog').getByRole('img', 'Single-use phone pairing QR code')).toBeVisible();
  await app.screenshot('pairing-desktop-en-dark');

  const redeem = () => fetch(new URL('/api/pos/phone-pairings', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: pairing.code, label: 'Counter phone' }),
  });
  const pairResults = await Promise.all([redeem(), redeem()]);
  expect(pairResults.map((response) => response.status).sort()).toEqual([201, 422]);
  const pairResponse = pairResults.find((response) => response.status === 201)!;
  expect(pairResponse.status).toBe(201);
  const { token } = await pairResponse.json();
  await expect.poll(async () => (await (await fetch(new URL('/api/pos/phone', app.baseUrl), { headers: { authorization: `Bearer ${token}` } })).json()).ready, { timeout: 15_000 }).toBe(true);
  await fetch(new URL('/api/pos/phone/heartbeat', app.baseUrl), { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  await screen.getByRole('dialog').getByRole('button', 'Close').last().tap();
  await expect(main.getByRole('button', '1 phone connected')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', '1 phone connected').tap();
  await expect(screen.getByRole('dialog', 'Paired Employee Phones').getByText('Counter phone')).toBeVisible();
  await expect(screen.getByRole('dialog', 'Paired Employee Phones').getByText('Connected · Ready')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.querySelector('[role="dialog"]')?.getAnimations().every((animation) => animation.playState === 'finished'))).toBe(true);
  await app.screenshot('manage-desktop-en-dark');
  await screen.getByRole('dialog', 'Paired Employee Phones').getByRole('button', 'Close').last().tap();
  const requestId = crypto.randomUUID();
  const scanResponse = await fetch(new URL('/api/pos/phone/scans', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ request_id: requestId, code: 'QR-DA-001' }),
  });
  expect(scanResponse.status).toBe(202);
  await expect(main.getByRole('list', 'Products in invoice').getByText('Mosaic Mirror')).toBeVisible();
  await expect(main.getByRole('list', 'Products in invoice')).toContainText('QR-DA-001');
  // R-PH: the laptop names what the phone added.
  await expect(main.getByRole('status').filter({ hasText: 'Scanned by phone: Mosaic Mirror (invoice qty: 1)' })).toBeVisible();
  const resultUrl = new URL(`/api/pos/phone/scans/${requestId}`, app.baseUrl);
  await expect.poll(async () => (await (await fetch(resultUrl, { headers: { authorization: `Bearer ${token}` } })).json()).status).toBe('completed');
  const result = await (await fetch(resultUrl, { headers: { authorization: `Bearer ${token}` } })).json();
  expect(result.result.quantity).toBe(1);
  expect(result.result.price).toBeUndefined();
  await main.getByRole('button', 'Review invoice').tap();
  const rejected = await fetch(new URL('/api/pos/phone/scans', app.baseUrl), {
    method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ request_id: crypto.randomUUID(), code: 'QR-DA-001' }),
  });
  expect(rejected.status).toBe(409);
  expect.soft((await rejected.json()).readiness).toBe('review');
  await screen.getByRole('dialog', 'Review invoice prices').getByRole('button', 'Back to editing').tap();
  await browser.evaluate((phoneToken) => localStorage.setItem('damascene-phone-scanner-token', phoneToken), token);
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('heading', 'Counter phone')).toBeVisible();
  await expect(screen.getByRole('button', 'Pause camera')).toBeVisible();
  await expect(screen.getByRole('button', 'End pairing')).toBeVisible();
  await screen.getByRole('button', 'Mute scan sound').tap();
  await expect(screen.getByRole('button', 'Enable scan sound')).toBeVisible();
  await screen.getByRole('button', 'Enable scan sound').tap();
  await expect(screen.getByRole('button', 'Mute scan sound')).toBeVisible();
  const tone = await browser.evaluate(async () => {
    const { playScanTone } = await import(new URL('src/utils/scanSound.js', document.baseURI).href);
    const audio = new OfflineAudioContext(1, 9600, 48000);
    playScanTone(audio);
    const samples = (await audio.startRendering()).getChannelData(0);
    return { peak: Math.max(...samples.map(Math.abs)), tail: Math.max(...samples.slice(8000).map(Math.abs)) };
  });
  expect(tone.peak).toBeGreaterThan(0.18);
  expect(tone.peak).toBeLessThanOrEqual(0.21);
  expect(tone.tail).toBe(0);
  await expect.poll(() => browser.evaluate(() => {
    const view = document.querySelector('.employeeCameraView')?.getBoundingClientRect();
    const reticle = document.querySelector('.employeeReticle')?.getBoundingClientRect();
    return view && reticle ? Math.abs((view.left + view.right) / 2 - (reticle.left + reticle.right) / 2) < 2 : false;
  })).toBe(true);
  await app.screenshot('phone-en-dark');
  for (const [width, height] of [[320, 568], [568, 320], [390, 844], [844, 390], [430, 932], [932, 430], [768, 1024], [1024, 768]]) {
    await browser.setViewport({ width, height });
    await expect.poll(() => browser.evaluate(() => {
      const view = document.querySelector('.employeeCameraView')?.getBoundingClientRect();
      const guide = document.querySelector('.employeeReticle')?.getBoundingClientRect();
      return Boolean(view && guide && Math.abs(guide.width - guide.height) < 1 && guide.width <= view.width * 0.57 && guide.height <= view.height * 0.71 && guide.width > 0);
    })).toBe(true);
  }
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'Pause camera').tap();
  await expect(screen.getByRole('button', /Resume scanning/i)).toHaveCount(2);
  // R-PH: a paused camera shows the released-camera panel in place of the viewfinder.
  await expect(screen.getByText('Camera paused to save battery')).toBeVisible();
  await expect(screen.getByLabel('Live camera view')).toBeHidden();
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.reload();
  await expect(screen.getByRole('button', 'إنهاء الربط')).toBeVisible();
  await app.screenshot('phone-ar-light');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.theme.v1', 'dark'));
  await browser.reload();
  await expect(screen.getByRole('button', 'إنهاء الربط')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const message = document.querySelector('.employeePhoneBody > p[role="alert"]');
    return message ? getComputedStyle(message).color : '';
  })).toBe('rgb(232, 213, 163)');
  await app.screenshot('phone-ar-dark');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.reload();
  await expect(screen.getByRole('button', 'End pairing')).toBeVisible();
  await app.screenshot('phone-en-light');
  await screen.getByRole('button', 'End pairing').tap();
  await screen.getByRole('dialog', 'End pairing').getByRole('button', 'Confirm end pairing').tap();
  await expect(screen.getByRole('heading', 'Phone not paired yet')).toBeVisible();
});

test('phone opens the issued QR and redeems it without a staff login', { session: 'store-manager', requires: ['browser'] }, async ({ app, screen, browser }) => {
  await app.open('/store/');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await browser.reload();
  await openFromRail(screen, 'Point of Sale');
  await screen.getByRole('main').getByRole('button', 'Pair phone scanner').tap();
  await expect(screen.getByRole('img', 'Single-use phone pairing QR code')).toBeVisible();
  const scannerUrl = await browser.evaluate(async () => {
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    const img = document.querySelector('img[alt="Single-use phone pairing QR code"]') as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement('canvas');
    const bounds = img.getBoundingClientRect();
    canvas.width = Math.round(bounds.width * devicePixelRatio); canvas.height = Math.round(bounds.height * devicePixelRatio);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return new BrowserQRCodeReader().decodeFromCanvas(canvas).getText();
  });
  await browser.clearCookies();
  await browser.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { value: {
      getHighEntropyValues: async () => ({ model: 'Pixel 8 Pro' }),
    } });
  });
  let model = '';
  await browser.route('**/api/pos/phone-pairings', async (route) => {
    model = JSON.parse(route.request.postData || '{}').device_name;
    await route.continue();
  });
  await browser.goto(scannerUrl);
  await expect(screen.getByRole('heading', 'Employee phone')).toBeVisible();
  expect.soft(model).toBe('Pixel 8 Pro');
  await expect(screen.getByRole('button', 'End pairing')).toBeVisible();
  await screen.getByRole('button', 'End pairing').tap();
  await screen.getByRole('dialog', 'End pairing').getByRole('button', 'Confirm end pairing').tap();
  await expect(screen.getByRole('heading', 'Phone not paired yet')).toBeVisible();
});

test('displayed pairing QR images decode across varied payloads', { session: 'store-manager', requires: ['browser'] }, async ({ app, browser }) => {
  await app.open('/store/');
  const failures = await browser.evaluate(async () => {
    const { generateQrCodeImage } = await import(new URL('src/utils/qrCodeImage.js', document.baseURI).href);
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    const reader = new BrowserQRCodeReader();
    let failures = 0;
    for (let i = 0; i < 40; i++) {
      const secret = Array.from({ length: 64 }, (_, j) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[(i * 17 + j * j * 7 + j * 13) % 62]).join('');
      const value = `${location.origin}/store/phone-scanner#${secret}`;
      const image = new Image(); image.src = (await generateQrCodeImage(value, { pixelsPerModule: 2 })).dataUrl; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 176;
      canvas.getContext('2d')!.drawImage(image, 0, 0, 176, 176);
      try { if (reader.decodeFromCanvas(canvas).getText() !== value) failures++; } catch { failures++; }
    }
    return failures;
  });
  expect(failures).toBe(0);
});

// #173: these payloads put a finder-like pattern in the QR data that ZXing took for a corner.
test('pairing QR images decode for origins whose data holds a finder-like pattern', { session: 'store-manager', requires: ['browser'] }, async ({ app, browser }) => {
  await app.open('/store/');
  const failures = await browser.evaluate(async () => {
    const { generateQrCodeImage } = await import(new URL('src/utils/qrCodeImage.js', document.baseURI).href);
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    const reader = new BrowserQRCodeReader();
    const corpusSecret = (i: number) => Array.from({ length: 64 }, (_, j) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[(i * 17 + j * j * 7 + j * 13) % 62]).join('');
    const pairing = (port: number, secret: string) => `http://127.0.0.1:${port}/store/phone-scanner#${secret}`;
    // [payload, pixels per module of the generated image, drawn size]: 2 px drawn at 176 is the pairing
    // dialog at device pixel ratio 1, at 352 ratio 2; 4 px at 228 is a crisp double-size rendering.
    const cases: [string, number, number][] = [
      ...[[46861, 0], [46861, 16], [46861, 38], [38613, 12], [36105, 5], [43501, 5], [32993, 31], [45980, 1], [50271, 37], [52812, 16]]
        .map(([port, i]): [string, number, number] => [pairing(port, corpusSecret(i)), 2, 176]),
      ...['klmGcvUf2iPYI6ypY7MMRhZOt4XKdjFyrRn8uwK8LoXrcMNTmXEGKp11H8nazCCS', 'aPn5cutlSFkQxw1cizlKpxzl5HOw1VTAoOzvbVnNcMrehJzJxD6OsHfdwYjh4cSf', 'vHPgnwIWsl2JmPmwalFVX1XsuoQkDB1bSBegeK0SX6B9HfLyR7bGZi3En2snR3lq']
        .flatMap((secret, n): [string, number, number][] => { const value = pairing([53987, 59177, 53782][n], secret); return [[value, 4, 228], [value, 2, 352]]; }),
    ];
    const failures: string[] = [];
    for (const [value, pixelsPerModule, size] of cases) {
      const image = new Image(); image.src = (await generateQrCodeImage(value, { pixelsPerModule })).dataUrl; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
      canvas.getContext('2d')!.drawImage(image, 0, 0, size, size);
      let text = '';
      try { text = reader.decodeFromCanvas(canvas).getText(); } catch (error) { text = (error as Error).name; }
      if (text !== value) failures.push(`${value.slice(17, 22)}#${value.slice(-6)} ${pixelsPerModule}px@${size}: ${text}`);
    }
    return failures;
  });
  expect(failures).toEqual([]);
});

test('concurrent redemption cannot exceed five paired phones', { session: 'store-manager', requires: ['browser'] }, async ({ app, browser }) => {
  await app.open('/store/');
  const outcomes = await browser.evaluate(async (csrf: string) => {
    const issue = async () => {
      const response = await fetch('/api/store-manager/pos/pairing-codes', { method: 'POST', headers: { accept: 'application/json', 'X-XSRF-TOKEN': csrf } });
      if (!response.ok) throw new Error(`Issue failed: ${response.status}`);
      return (await response.json()).code;
    };
    const redeem = (code: string) => fetch('/api/pos/phone-pairings', {
      method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ code, label: 'Counter phone' }),
    });
    for (let i = 0; i < 4; i++) {
      const response = await redeem(await issue());
      if (response.status !== 201) throw new Error(`Initial pairing failed: ${response.status}`);
    }
    const code = await issue();
    const responses = await Promise.all([redeem(code), redeem(code)]);
    const phones = await (await fetch('/api/store-manager/pos/phones')).json();
    return { statuses: responses.map((response) => response.status).sort(), count: phones.devices.length };
  }, await staffXsrfToken(browser));
  expect(outcomes.statuses).toEqual([201, 422]);
  expect(outcomes.count).toBe(5);
});
