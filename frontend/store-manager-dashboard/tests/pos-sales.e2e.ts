import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { unsavedForms } from '../../tests/support/unsavedText.mjs';
import { browserApi } from './support/staffSignIn';
import { pressEnter } from './support/till';

// Leaving the page releases its invoice lease with DELETE, but the page also
// renews that lease with POST to the same URL every 5 s, so a wait on the URL
// alone can catch a renewal. `status` settles with the DELETE's status only.
async function watchLeaseRelease(browser: Browser): Promise<{ status: Promise<number> }> {
  let resolveStatus: (status: number) => void = () => {};
  const status = new Promise<number>((resolve) => { resolveStatus = resolve; });
  await browser.route('**/api/store-manager/pos/draft/lease', async (route) => {
    if (route.request.method !== 'DELETE') {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    resolveStatus(response.status);
    await route.fulfill({ status: response.status, headers: { ...response.headers }, body: await response.text() });
  });
  return { status };
}

test('a store manager scans shared QR labels and keeps the phone invoice total live', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.reload();
  const navigation = screen.getByRole('navigation', 'Main navigation');
  await expect(navigation.getByRole('link', 'Point of Sale')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'Point of Sale');

  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'Point of Sale', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'Scan with camera')).toBeHidden();
  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('button', 'Scan with camera')).toBeVisible();
  await expect(browser.locator('[data-auth-theme="dark"][lang="en"][dir="ltr"]')).toBeVisible();
  const product = await browser.evaluate(async () => {
    const response = await fetch('/api/store-manager/pos/products?search=Mosaic%20Mirror');
    const payload = await response.json();
    return payload.data.products.find((item) => item.name === 'Mosaic Mirror');
  });
  expect(product.qr_code).toMatch(/^QR-DA-\d{3,}$/);
  expect(product.qr_code).toBe('QR-DA-001');
  const secondProduct = await browser.evaluate(async () => {
    const response = await fetch('/api/store-manager/pos/products?search=Stock%20Transfer%20Test%20Tray');
    const payload = await response.json();
    return payload.data.products.find((item) => item.name === 'Stock Transfer Test Tray');
  });
  expect(secondProduct.qr_code).toMatch(/^QR-DA-\d{3,}$/);
  expect(secondProduct.qr_code).toBe('QR-DA-009');

  async function scanSharedCode() {
    await browser.evaluate((code) => {
      for (const key of [...code, 'Enter']) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      }
    }, product.qr_code);
  }

  await scanSharedCode();
  await scanSharedCode();
  // On the phone too a line holds its own quantity, with nothing to open first (#404).
  const cartEditor = main.getByRole('group', 'Quantity of Mosaic Mirror');
  await expect(cartEditor).toHaveText('2');

  const zxingModuleUrl = await browser.evaluate(async () => {
    const moduleUrl = new URL('tests/browser-modules.js', document.baseURI).href;
    const { BrowserQRCodeReader } = await import(moduleUrl);
    const originalDecodeFromVideoDevice = BrowserQRCodeReader.prototype.decodeFromVideoDevice;
    const retryableErrors = new Set(['NotFoundException', 'ChecksumException', 'FormatException']);
    document.documentElement.dataset.e2eDecodeSuccesses = '0';
    document.documentElement.dataset.e2eRetryableErrors = '0';
    document.documentElement.dataset.e2eFatalErrors = '0';
    document.documentElement.dataset.e2eCallbackErrors = '0';
    document.documentElement.dataset.e2eScanEvents = '[]';
    const recordScanEvent = (kind, code = '') => {
      const events = JSON.parse(document.documentElement.dataset.e2eScanEvents);
      events.push({ kind, at: performance.now(), code });
      document.documentElement.dataset.e2eScanEvents = JSON.stringify(events.slice(-300));
    };
    window.addEventListener('unhandledrejection', (event) => {
      document.documentElement.dataset.e2eCallbackErrors = String(Number(document.documentElement.dataset.e2eCallbackErrors) + 1);
    });
    BrowserQRCodeReader.prototype.decodeFromVideoDevice = function (deviceId, video, callback) {
      return originalDecodeFromVideoDevice.call(this, deviceId, video, (result, error, controls) => {
        if (result) {
          document.documentElement.dataset.e2eDecodeSuccesses = String(Number(document.documentElement.dataset.e2eDecodeSuccesses) + 1);
          document.documentElement.dataset.e2eLastDecodedCode = result.getText();
          recordScanEvent('success', result.getText());
        } else if (error && retryableErrors.has(error.name)) {
          document.documentElement.dataset.e2eRetryableErrors = String(Number(document.documentElement.dataset.e2eRetryableErrors) + 1);
          recordScanEvent(error.name === 'NotFoundException' ? 'absence' : 'retryable', error.name);
        } else if (error) {
          document.documentElement.dataset.e2eFatalErrors = String(Number(document.documentElement.dataset.e2eFatalErrors) + 1);
          recordScanEvent('fatal', error.name);
        } else {
          recordScanEvent('absence');
        }

        try {
          return callback(result, error, controls);
        } catch (callbackError) {
          document.documentElement.dataset.e2eCallbackErrors = String(Number(document.documentElement.dataset.e2eCallbackErrors) + 1);
          recordScanEvent('callback-error', callbackError?.name || 'unknown');
          throw callbackError;
        }
      });
    };
    return moduleUrl;
  });
  const imageModuleUrl = await browser.evaluate(() => new URL('src/utils/qrCodeImage.js', document.baseURI).href);
  const qrRegressionCases = await browser.evaluate(async ({ decoderUrl, imageUrl, firstCode, secondCode }) => {
    const { BrowserQRCodeReader } = await import(decoderUrl);
    const { generateQrCodeImage } = await import(imageUrl);
    const values = [firstCode, 'QR-DA-008', secondCode, 'QR-DA-1234567890123456789'];
    const reader = new BrowserQRCodeReader();
    const cases = [];

    for (const value of values) {
      const imageData = await generateQrCodeImage(value);
      const image = new Image();
      image.src = imageData.dataUrl;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      cases.push({
        expected: value,
        decoded: reader.decodeFromCanvas(canvas).getText(),
        width: image.naturalWidth,
        moduleCount: imageData.moduleCount,
        pixelsPerModule: imageData.pixelsPerModule,
        quietZoneModules: imageData.quietZoneModules,
      });
    }

    return cases;
  }, {
    decoderUrl: zxingModuleUrl,
    imageUrl: imageModuleUrl,
    firstCode: product.qr_code,
    secondCode: secondProduct.qr_code,
  });
  expect(qrRegressionCases.map(({ decoded }) => decoded)).toEqual([
    'QR-DA-001',
    'QR-DA-008',
    'QR-DA-009',
    'QR-DA-1234567890123456789',
  ]);
  expect(qrRegressionCases.every((item) => item.width === (item.moduleCount + item.quietZoneModules * 2) * item.pixelsPerModule)).toBe(true);
  expect(qrRegressionCases.every((item) => item.pixelsPerModule === 12 && item.quietZoneModules === 4)).toBe(true);

  const cameraQrImage = (await browser.evaluate(async ({ imageUrl, code }) => {
    const { generateQrCodeImage } = await import(imageUrl);
    return (await generateQrCodeImage(code)).dataUrl;
  }, { imageUrl: imageModuleUrl, code: product.qr_code }));
  const secondCameraQrImage = (await browser.evaluate(async ({ imageUrl, code }) => {
    const { generateQrCodeImage } = await import(imageUrl);
    return (await generateQrCodeImage(code)).dataUrl;
  }, { imageUrl: imageModuleUrl, code: secondProduct.qr_code }));

  const secondAssetDecode = await browser.evaluate(async ({ moduleUrl, dataUrl }) => {
    const { BrowserQRCodeReader } = await import(moduleUrl);
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    const result = new BrowserQRCodeReader().decodeFromCanvas(canvas);
    return result.getText();
  }, { moduleUrl: zxingModuleUrl, dataUrl: secondCameraQrImage });
  expect(secondAssetDecode).toBe(secondProduct.qr_code);

  await browser.evaluate(async ({ firstUrl, secondUrl }) => {
    async function loadImage(source) {
      const image = new Image();
      image.src = source;
      await image.decode();
      return image;
    }
    const [firstImage, secondImage] = await Promise.all([loadImage(firstUrl), loadImage(secondUrl)]);
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    canvas.dataset.e2eCameraFeed = 'true';
    canvas.style.position = 'fixed';
    canvas.style.left = '-10000px';
    document.body.append(canvas);
    const context = canvas.getContext('2d');
    document.documentElement.dataset.e2eQrImage = 'first';
    const drawFrame = () => {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const selection = document.documentElement.dataset.e2eQrImage;
      const image = selection === 'blank' ? null : selection === 'second' ? secondImage : firstImage;
      if (image) context.drawImage(image, 140, 60, image.naturalWidth, image.naturalHeight);
      requestAnimationFrame(drawFrame);
    };
    drawFrame();
    document.documentElement.dataset.e2eCameraAcquisitions = '0';

    const mediaDevices = navigator.mediaDevices;
    const originalGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = async (constraints) => {
      if (!constraints?.video) return originalGetUserMedia(constraints);
      document.documentElement.dataset.e2eCameraAcquisitions = String(Number(document.documentElement.dataset.e2eCameraAcquisitions) + 1);
      return canvas.captureStream(20);
    };
  }, { firstUrl: cameraQrImage, secondUrl: secondCameraQrImage });

  await main.getByRole('button', 'Scan with camera').tap();
  const camera = screen.getByRole('dialog', 'Continuous Mobile Camera Scan');
  const runningTotalInFooter = await browser.evaluate(() => {
    const footer = document.querySelector('[role="dialog"] footer');
    return footer?.textContent.includes('Invoice:') ?? false;
  });
  expect(runningTotalInFooter).toBe(true);
  await expect(camera.getByRole('button', 'Done Scanning, Return to Invoice')).toBeVisible();
  const englishTotal = `$${(Number(product.price) * 3).toLocaleString('en-US')}`;
  await expect(camera.getByText(englishTotal, { exact: true })).toBeVisible();
  await expect(camera.getByText(`Scanned ${product.qr_code}`, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(camera.getByText('Invoice: 3 pieces', { exact: true })).toBeVisible();
  await app.screenshot('pos-camera-footer-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await expect(main.getByRole('button', 'Scan with camera')).toBeHidden();
  await expect(camera).toBeVisible();
  await browser.setViewport({ width: 390, height: 844 });
  const firstDecodeSuccesses = await browser.evaluate(() => Number(document.documentElement.dataset.e2eDecodeSuccesses));
  expect(firstDecodeSuccesses).toBeGreaterThan(0);
  const cameraFeed = await browser.evaluate(() => new Promise((resolve) => {
    const video = document.querySelector('[role="dialog"] video');
    video.requestVideoFrameCallback((_, metadata) => resolve({
      width: video.videoWidth,
      height: video.videoHeight,
      paused: video.paused,
      trackStates: video.srcObject?.getVideoTracks().map((track) => track.readyState) || [],
      presentedFrames: metadata.presentedFrames,
      acquisitions: Number(document.documentElement.dataset.e2eCameraAcquisitions),
    }));
  }));
  expect(cameraFeed.width).toBe(640);
  expect(cameraFeed.height).toBe(480);
  expect(cameraFeed.paused).toBe(false);
  expect(cameraFeed.trackStates).toContain('live');
  expect(cameraFeed.presentedFrames).toBeGreaterThan(0);
  expect(cameraFeed.acquisitions).toBeGreaterThan(0);
  const cameraTheme = await browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).backgroundColor);
  expect(cameraTheme).toBe('rgb(60, 36, 36)');

  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1000)));
  await expect(camera.getByText('Invoice: 3 pieces', { exact: true })).toBeVisible();
  const heldCodeSuccesses = await browser.evaluate(() => Number(document.documentElement.dataset.e2eDecodeSuccesses));
  expect(heldCodeSuccesses).toBeGreaterThan(firstDecodeSuccesses);
  const firstVideoFrameHash = await browser.evaluate(() => {
    const video = document.querySelector('[role="dialog"] video');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data).reduce((hash, value) => ((hash * 31) + value) >>> 0, 0);
  });
  await browser.evaluate(() => {
    document.documentElement.dataset.e2eQrImage = 'second';
  });
  const changedVideoFrame = () => browser.evaluate(() => {
    const video = document.querySelector('[role="dialog"] video');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data).reduce((hash, value) => ((hash * 31) + value) >>> 0, 0);
  });
  await expect.poll(changedVideoFrame).not.toBe(firstVideoFrameHash);
  const secondVideoDecode = await browser.evaluate(async (moduleUrl) => {
    const { BrowserQRCodeReader } = await import(moduleUrl);
    const video = document.querySelector('[role="dialog"] video');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    try {
      return { text: new BrowserQRCodeReader().decodeFromCanvas(canvas).getText() };
    } catch (error) {
      return { error: error.name };
    }
  }, zxingModuleUrl);
  expect(secondVideoDecode.text).toBe(secondProduct.qr_code);
  const secondScanSuccesses = await browser.evaluate(() => Number(document.documentElement.dataset.e2eDecodeSuccesses));
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.e2eLastDecodedCode)).toBe(secondProduct.qr_code);
  const cameraErrors = await browser.evaluate(() => ({
    fatal: Number(document.documentElement.dataset.e2eFatalErrors),
    callback: Number(document.documentElement.dataset.e2eCallbackErrors),
  }));
  expect(cameraErrors).toEqual({ fatal: 0, callback: 0 });
  const updatedEnglishTotal = `$${(Number(product.price) * 3 + Number(secondProduct.price)).toLocaleString('en-US')}`;
  await expect(camera.getByText(updatedEnglishTotal, { exact: true })).toBeVisible();
  await expect(camera.getByText(`Scanned ${secondProduct.qr_code}`, { exact: true })).toBeVisible({ timeout: 10_000 });

  await browser.evaluate(() => {
    document.documentElement.dataset.e2eBlankStartedAt = String(performance.now());
    document.documentElement.dataset.e2eQrImage = 'blank';
  });
  const absenceProof = await browser.evaluate(() => new Promise((resolve) => {
    const startedAt = performance.now();
    const inspect = () => {
      const blankStartedAt = Number(document.documentElement.dataset.e2eBlankStartedAt);
      const events = JSON.parse(document.documentElement.dataset.e2eScanEvents)
        .filter((event) => event.at >= blankStartedAt);
      let absenceRun = [];
      for (const event of events) {
        if (event.kind === 'success') absenceRun = [];
        else if (event.kind === 'absence') absenceRun.push(event);
        if (absenceRun.length >= 2 && absenceRun.at(-1).at - absenceRun[0].at >= 700) {
          resolve({
            proven: true,
            durationMs: Math.round(absenceRun.at(-1).at - absenceRun[0].at),
            events: absenceRun.slice(-4),
          });
          return;
        }
      }
      if (performance.now() - startedAt >= 10_000) {
        resolve({ proven: false, events: events.slice(-20) });
        return;
      }
      setTimeout(inspect, 100);
    };
    inspect();
  }));
  expect(absenceProof.proven).toBe(true);
  expect(absenceProof.durationMs).toBeGreaterThanOrEqual(700);
  await browser.evaluate(() => { document.documentElement.dataset.e2eQrImage = 'second'; });
  await expect.poll(() => browser.evaluate(() => Number(document.documentElement.dataset.e2eDecodeSuccesses)), { timeout: 10_000 }).toBeGreaterThan(secondScanSuccesses);
  const rearmedCode = await browser.evaluate(() => JSON.parse(document.documentElement.dataset.e2eScanEvents)
    .filter((event) => event.kind === 'success')
    .at(-1)?.code);
  expect(rearmedCode).toBe(secondProduct.qr_code);
  const rearmedEnglishTotal = `$${(Number(product.price) * 3 + Number(secondProduct.price) * 2).toLocaleString('en-US')}`;
  await expect(camera.getByText(rearmedEnglishTotal, { exact: true })).toBeVisible();
  await expect(camera.getByText(`Scanned ${secondProduct.qr_code}`, { exact: true })).toBeVisible();
  const finalCameraErrors = await browser.evaluate(() => ({
    fatal: Number(document.documentElement.dataset.e2eFatalErrors),
    callback: Number(document.documentElement.dataset.e2eCallbackErrors),
  }));
  expect(finalCameraErrors).toEqual({ fatal: 0, callback: 0 });
  await camera.getByRole('button', 'Done Scanning, Return to Invoice').tap();
  await expect(camera).toBeHidden();
  await expect(main.getByRole('group', 'Quantity of Mosaic Mirror')).toHaveText('3');
  await expect(main.getByRole('group', 'Quantity of Stock Transfer Test Tray')).toHaveText('2');
  await main.getByRole('button', 'Remove Mosaic Mirror from invoice').tap();
  await main.getByRole('button', 'Remove Stock Transfer Test Tray from invoice').tap();
  await expect(main.getByText('Invoice is empty')).toBeVisible();
  await browser.setViewport({ width: 1280, height: 800 });
  const release = await watchLeaseRelease(browser);
  await openFromRail(screen, 'Home');
  expect(await release.status).toBe(204);
});

test('the Arabic phone-camera invoice uses Western digits and has no desktop trigger', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.reload();
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('link', 'بيع حضوري')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'بيع حضوري');

  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'بيع حضوري', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'مسح بالكاميرا')).toBeHidden();
  // Owner, 2026-12-23: the page says its name once. Since 2026-12-27 (#404) the top bar holds that name alone, and
  // both actions stand in the page's first row.
  await expect(main.getByRole('heading', 'بيع حضوري')).toHaveCount(1);
  await expect(browser.locator('[data-staff-page-head]').getByRole('button')).toHaveCount(0);
  await expect(main.getByRole('button', 'ربط الهاتف كقارئ')).toBeVisible();
  await expect(main.getByRole('button', 'الإرجاعات والتالف')).toBeVisible();
  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('button', 'مسح بالكاميرا')).toBeVisible();
  const product = await browser.evaluate(async () => {
    const response = await fetch('/api/store-manager/pos/products?search=Mosaic%20Mirror');
    const payload = await response.json();
    return payload.data.products.find((item) => item.name === 'Mosaic Mirror');
  });
  expect(product).toMatchObject({ name: 'Mosaic Mirror', qr_code: 'QR-DA-001', price: 95 });
  await browser.evaluate((code) => {
    for (const key of [...code, 'Enter']) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
  }, product.qr_code);
  await expect(main.getByRole('group', 'كمية Mosaic Mirror')).toHaveText('1');
  await browser.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(10);
  });

  await main.getByRole('button', 'مسح بالكاميرا').tap();
  const camera = screen.getByRole('dialog', 'مسح QR المتتالي بكاميرا الهاتف');
  await expect(camera.getByText('الفاتورة الحالية: قطعة واحدة', { exact: true })).toBeVisible();
  await expect(camera.getByText('$95', { exact: true })).toBeVisible();
  await app.screenshot('pos-camera-footer-ar-light-mobile-western-digits');
  await browser.setViewport({ width: 1280, height: 800 });
  await expect(main.getByRole('button', 'مسح بالكاميرا')).toBeHidden();
  await expect(camera).toBeVisible();
  await browser.setViewport({ width: 390, height: 844 });
  await camera.getByRole('button', 'إنهاء المسح والعودة للفاتورة').tap();
  await expect(camera).toBeHidden();
  await main.getByRole('button', 'حذف Mosaic Mirror من الفاتورة').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible();
  await browser.setViewport({ width: 1280, height: 800 });
  const release = await watchLeaseRelease(browser);
  await openFromRail(screen, 'الرئيسية');
  expect(await release.status).toBe(204);
});

test('a store manager confirms a negotiated POS sale and prints its receipt', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');

  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await openFromRail(screen, 'بيع حضوري');
  await expect(main.getByRole('heading', 'بيع حضوري', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeVisible();
  await app.screenshot('pos-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await app.screenshot('pos-mobile');
  const quickAdd = main.getByRole('region', 'إضافة سريعة من الكتالوج');
  await quickAdd.getByLabel('البحث عن منتج بالاسم').fill('Mosaic Mirror');

  const addMirror = quickAdd.getByRole('button', 'إضافة Mosaic Mirror');
  await expect(addMirror).toBeVisible({ timeout: 10_000 });
  const catalogResults = main.getByRole('list', 'نتائج البحث عن المنتجات');
  const mosaicResult = catalogResults.getByRole('listitem').filter({ hasText: 'Mosaic Mirror' });
  await expect(mosaicResult).toHaveCount(1);
  await expect(mosaicResult.getByText('المتاح في الفرع 3', { exact: true })).toBeVisible();
  await expect(mosaicResult).toContainText('ديكور يدوي');
  await expect(mosaicResult).toContainText('QR-DA-001');
  await addMirror.tap();
  await addMirror.tap();
  await expect(main.getByText('قطعتان')).toBeVisible();
  // On the phone too a line holds its own quantity, with nothing to open first (#404).
  const cartEditor = main.getByRole('group', 'كمية Mosaic Mirror');
  await expect(cartEditor).toHaveText('2');
  await app.screenshot('pos-mobile-cart');
  await cartEditor.getByRole('button', 'إنقاص كمية Mosaic Mirror').tap();
  await expect(cartEditor).toHaveText('1');
  await cartEditor.getByRole('button', 'زيادة كمية Mosaic Mirror').tap();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();

  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByLabel('سعر البيع المتفق عليه لـ Mosaic Mirror')).toBeVisible();
  await dialog.getByLabel('سعر البيع المتفق عليه لـ Mosaic Mirror').fill('80');
  await dialog.getByLabel('الإجمالي المتفق عليه').fill('150');
  await expect(dialog.getByText('$150', { exact: true })).toBeVisible();
  // #179: agreed prices live on this page only, so leaving asks until the sale is confirmed.
  expect(await unsavedForms(browser)).toBe(1);
  let catalogRequestsAfterConfirm = 0;
  await browser.route('**/api/store-manager/pos/products**', async (route) => {
    catalogRequestsAfterConfirm += 1;
    await route.continue();
  });
  await dialog.getByRole('button', 'تثبيت البيع').tap();

  await expect(main.getByText('تم تثبيت البيع', { exact: false })).toBeVisible({ timeout: 10_000 });
  expect(catalogRequestsAfterConfirm).toBe(0);
  expect(await unsavedForms(browser)).toBe(0);
  await expect(main.getByText('Mosaic Mirror', { exact: true })).toBeVisible();
  await expect(main.getByText('2 × $80', { exact: true })).toBeVisible();
  await expect(main.getByText('$150', { exact: true })).toBeVisible();
  await expect(main.getByText('فاتورة بيع حضوري', { exact: true })).toBeVisible();
  // Only a receipt printed again, from the daily log, says that it is a copy.
  await expect(main.getByRole('article', 'فاتورة البيع المؤكد')).not.toContainText('نسخة');
  await app.screenshot('pos-mobile-receipt');
  // Paper is white: with a dark screen the printed receipt is still black on white (#201).
  await browser.emulateMedia({ colorScheme: 'dark' });
  expect(await browser.evaluate(() => {
    const printRules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
      .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.media.mediaText === 'print');
    printRules.forEach((rule) => { rule.media.mediaText = 'all'; });
    const receipt = document.querySelector('[aria-label="فاتورة البيع المؤكد"]')!;
    const inks = [receipt, ...receipt.querySelectorAll('*')].map((element) => {
      const { color, backgroundColor } = getComputedStyle(element);
      return `${color} on ${backgroundColor}`;
    });
    const lines = [...receipt.querySelectorAll('*')].map((element) => getComputedStyle(element))
      .filter((style) => Number.parseFloat(style.borderBlockEndWidth) > 0).map((style) => style.borderBlockEndColor);
    const paper = getComputedStyle(document.body).backgroundColor;
    printRules.forEach((rule) => { rule.media.mediaText = 'print'; });
    return { printRules: printRules.length > 0, inks: [...new Set(inks)], lines: [...new Set(lines)], paper };
  })).toEqual({
    printRules: true, inks: ['rgb(0, 0, 0) on rgb(255, 255, 255)'], lines: ['rgb(0, 0, 0)'], paper: 'rgb(255, 255, 255)',
  });
  // A till prints on an 80 mm roll: the page is as wide as the roll and as long as the receipt.
  const paper = await browser.evaluate(() => {
    const pageSizes = () => [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
      .filter((rule) => rule instanceof CSSPageRule).map((rule) => rule.style.getPropertyValue('size'));
    const mm = (pixels: number) => pixels * 25.4 / 96;
    window.dispatchEvent(new Event('beforeprint'));
    const receipt = document.querySelector('[aria-label="فاتورة البيع المؤكد"]')!;
    const { width, height } = receipt.getBoundingClientRect();
    const [pageWidth, pageHeight] = (pageSizes()[0] ?? '').split(' ').map(Number.parseFloat);
    const printed = {
      pageWidth, receiptWidth: Math.round(mm(width)), spare: Math.floor(pageHeight - mm(height)),
      tooWide: receipt.scrollWidth > receipt.clientWidth,
    };
    window.dispatchEvent(new Event('afterprint'));
    return { ...printed, leftover: pageSizes().length };
  });
  expect(paper).toEqual({ pageWidth: 80, receiptWidth: 80, spare: 0, tooWide: false, leftover: 0 });
  await browser.emulateMedia({ colorScheme: 'light' });
  await main.getByRole('button', 'طباعة الفاتورة').tap();
  await main.getByRole('button', 'بيع جديد').tap();
  await main.getByRole('region', 'إضافة سريعة من الكتالوج').getByLabel('البحث عن منتج بالاسم').fill('Mosaic Mirror');
  await expect(mosaicResult).toHaveCount(1);
  await expect(mosaicResult.getByText('المتاح في الفرع 1', { exact: true })).toBeVisible();
});

// #243: a POS whose invoice draft is held by another tab or device answers the lease with 409.
// The page explains the conflict in Arabic and recovers when the other tab releases the lease, and
// failed «العودة للتعديل», «تثبيت البيع» and «بيع جديد» requests say why in Arabic.
test('the POS explains a draft held elsewhere and shows failed review, sale and new-sale requests', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  const product = 'Stock Transfer Test Tray';
  const lease = '/api/store-manager/pos/draft/lease';
  const otherTab = { tab_id: crypto.randomUUID() };
  await app.open('/store/');
  // The preceding tab's lease can take up to 15 s to expire.
  await expect.poll(async () => (await browserApi(browser, lease, 'POST', otherTab)).status, { timeout: 20_000 }).toBe(200);
  let failEdit = false;
  let failSale = false;
  await browser.route('**/api/store-manager/pos/draft/edit', async (route) => {
    if (failEdit) await route.fulfill({ status: 500, json: { message: 'Server Error' } });
    else await route.continue();
  });
  await browser.route('**/api/store-manager/pos/draft/sale', async (route) => {
    if (failSale) await route.fulfill({ status: 409, json: { message: 'Available stock changed.' } });
    else await route.continue();
  });

  await app.open('/store/pos');
  await expect(main.getByRole('heading', 'بيع حضوري', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const toasts = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  // The reason and the way out stand where the invoice would be (#404), not in a message in the corner.
  const heldElsewhere = main.getByRole('status').filter({ hasText: 'البيع مفتوح في مكان آخر' });
  await expect(heldElsewhere).toBeVisible({ timeout: 10_000 });
  await expect(heldElsewhere).toContainText('أغلقها هناك');
  await expect(toasts).toHaveCount(0);
  await expect(main.getByRole('button', 'مراجعة الفاتورة')).toHaveCount(0);
  await expect(screen.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(screen.getByText('POS is already open in another tab.', { exact: false })).toHaveCount(0);

  const catalog = main.getByRole('region', 'منتجات الفرع');
  await catalog.getByLabel('البحث عن منتج بالاسم').fill(product);
  await expect(catalog.getByRole('button', `إضافة ${product}`)).toBeDisabled();
  expect((await browserApi(browser, lease, 'DELETE', otherTab)).status).toBe(204);
  await expect(heldElsewhere).toBeHidden({ timeout: 10_000 });
  await expect(catalog.getByRole('button', `إضافة ${product}`)).toBeEnabled({ timeout: 10_000 });
  await catalog.getByRole('button', `إضافة ${product}`).tap();
  await expect(main.getByRole('button', `حذف ${product} من الفاتورة`).first()).toBeAttached();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  const review = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  await expect(review.getByRole('button', 'تثبيت البيع')).toBeVisible();

  // Failed operations show as the app's toast; the review window stays open and holds no error line (17.3, Q52).
  failEdit = true;
  await review.getByRole('button', 'العودة للتعديل').tap();
  await expect.soft(toasts.filter({ hasText: 'تعذّر العودة إلى تعديل الفاتورة، أعد المحاولة.' })).toBeVisible();
  await expect(review).toBeVisible();

  failSale = true;
  await review.getByRole('button', 'تثبيت البيع').tap();
  await expect.soft(toasts.filter({ hasText: 'تغير الرصيد المتاح؛ راجع الكمية ثم حاول مرة أخرى.' })).toBeVisible();
  await expect.soft(review.getByRole('alert')).toHaveCount(0);
  await expect.soft(screen.getByText('Available stock changed.', { exact: false })).toHaveCount(0);

  failSale = false;
  await review.getByRole('button', 'تثبيت البيع').tap();
  await expect(main.getByRole('button', 'بيع جديد')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'بيع جديد').tap();
  await expect.soft(toasts.filter({ hasText: 'تعذّر بدء بيع جديد، أعد المحاولة.' })).toBeVisible();
  await expect(main.getByRole('button', 'بيع جديد')).toBeVisible();

  failEdit = false;
  await main.getByRole('button', 'بيع جديد').tap();
  await expect(main.getByText('الفاتورة فارغة')).toBeVisible({ timeout: 10_000 });
});

test('«عرض … أيضاً» asks for the next page also when a product moved between two answers', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const pages: number[] = [];
  const product = (id: number) => ({ id, name: `Tray ${id}`, sku: `T-${id}`, price: '10.00', available_quantity: 3, images: [], image: null });
  await browser.route('**/api/store-manager/pos/products**', async (route) => {
    const page = Number(new URL(route.request.url).searchParams.get('page') ?? 1);
    pages.push(page);
    // Page 2 begins with the last product of page 1, and page 3 has the rest.
    const [from, to] = [[1, 50], [50, 99], [100, 120]][page - 1];
    await route.fulfill({ json: { message: 'Products', data: { products: Array.from({ length: to - from + 1 }, (_, index) => product(from + index)), total: 120 } } });
  });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const more = main.getByRole('button', /^عرض .* أيضاً$/);
  await more.tap({ timeout: 15_000 });
  await expect(main.getByText('Tray 99', { exact: true })).toBeVisible();
  await more.tap();
  await expect(main.getByText('Tray 120', { exact: true })).toBeVisible();
  await expect(more).toHaveCount(0);
  expect(Math.max(...pages)).toBe(3);
});

test('a late answer to Enter leaves the next typed name in the field', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const product = (id: number, name: string) => ({ id, name, sku: `T-${id}`, price: '10.00', available_quantity: 3, images: [], image: null });
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  const address = '**/api/store-manager/pos/products**';
  await browser.route(address, async (route) => {
    const words = new URL(route.request.url).searchParams.get('search') ?? '';
    if (words === 'Mosaic') await held;
    // The page holds 1 of 120 products. The product of the first name comes with its answer; the second name fits nothing.
    const products = words ? (words === 'Mosaic' ? [product(1, 'Mosaic Mirror')] : []) : [product(900, 'Tray')];
    await route.fulfill({ json: { message: 'Products', data: { products, total: words ? products.length : 120 } } });
  });
  const lines: string[] = [];
  const line = /\/pos\/draft\/line$/;
  await browser.route(line, async (route) => { lines.push(route.request.method); await route.fulfill({ status: 409, json: {} }); });
  await app.open('/store/pos');
  const search = screen.getByRole('main').getByLabel('البحث عن منتج بالاسم');
  await expect(screen.getByRole('main').getByRole('button', /Tray/)).toBeEnabled({ timeout: 30_000 });
  await search.fill('Mosaic');
  await pressEnter(browser);
  await search.fill('Next name');
  answer();

  await expect.poll(() => lines.length).toBe(1);
  await expect(search).toHaveValue('Next name');
  // The name is not marked, so the next key does not write over it.
  expect(await browser.evaluate(() => (document.activeElement as HTMLInputElement).selectionStart)).toBe('Next name'.length);
  await browser.unroute(address);
  await browser.unroute(line);
});

test('the till asks the server once for a typed word, and Enter asks without waiting', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const asked: string[] = [];
  let answerAfter = 0;
  const product = (id: number, name: string) => ({ id, name, sku: `T-${id}`, price: '10.00', available_quantity: 3, images: [], image: null });
  await browser.route('**/api/store-manager/pos/products**', async (route) => {
    const words = new URL(route.request.url).searchParams.get('search') ?? '';
    // The page holds 50 trays of 120 products. A word brings two that it does not hold.
    const products = words
      ? [1, 2].map((copy) => product(200 + copy, `${words} ${copy}`))
      : Array.from({ length: 50 }, (_, index) => product(index + 1, `Tray ${index + 1}`));
    if (words) {
      asked.push(words);
      await new Promise((resolve) => setTimeout(resolve, answerAfter));
    }
    await route.fulfill({ json: { message: 'Products', data: { products, total: words ? 2 : 120 } } });
  });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const search = main.getByLabel('البحث عن منتج بالاسم');
  // The invoice is ready too: the page of the test before gives it back a moment later.
  await expect(main.getByRole('button', /Tray 50/)).toBeEnabled({ timeout: 30_000 });
  // What the page says on the way, and when the last letter and Enter came.
  await browser.evaluate(() => {
    const page = Object.assign(window, { saidNothing: false, lastLetter: 0, enter: 0 });
    new MutationObserver(() => { page.saidNothing ||= document.body.innerText.includes('لا يوجد منتج بهذا الاسم'); }).observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener('input', (event) => { page.lastLetter = event.timeStamp; }, true);
    document.addEventListener('keydown', (event) => { if (event.key === 'Enter') page.enter = event.timeStamp; }, true);
  });
  const askedAfter = (moment: 'lastLetter' | 'enter') => browser.evaluate((name) => performance.getEntriesByType('resource').filter((entry) => /pos\/products\?.*search=[^&]/.test(entry.name)).at(-1)!.startTime
    - (window as unknown as Record<string, number>)[name], moment);

  // Products of the page show while the server is still asked; the rest comes with its one answer.
  answerAfter = 600;
  await search.pressSequentially('Tray 4');
  await expect(main.getByText('Tray 44', { exact: true })).toBeVisible();
  await expect(main.getByText('Tray 50', { exact: true })).toHaveCount(0);
  await expect(main.getByText('Tray 4 2', { exact: true })).toBeVisible();
  expect(asked).toEqual(['Tray 4']);

  // An emptied field has the catalog at once. A word that the page does not know counts as searching until the answer.
  await search.fill('');
  await expect(main.getByText('Tray 50', { exact: true })).toBeVisible();
  await search.pressSequentially('صندوق');
  await expect(main.getByText('جارٍ البحث…')).toBeVisible();
  await expect(main.getByText('صندوق 2', { exact: true })).toBeVisible();
  expect(asked).toEqual(['Tray 4', 'صندوق']);
  expect(await askedAfter('lastLetter')).toBeGreaterThan(200);

  // Enter right after the last letter asks at once. The end of the wait asks no second time, the answer here or not.
  for (const [word, delay] of [['فانوس', 0], ['مبخرة', 600]] as const) {
    asked.length = 0;
    answerAfter = delay;
    await search.fill('');
    await search.pressSequentially(word);
    await search.press('Enter');
    await expect(main.getByRole('button', new RegExp(`${word} 1`))).toBeFocused();
    expect(await askedAfter('enter')).toBeLessThan(100);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(asked).toEqual([word]);
    await expect(main.getByText(`${word} 2`, { exact: true })).toBeVisible();
  }
  expect(await browser.evaluate(() => (window as unknown as { saidNothing: boolean }).saidNothing)).toBe(false);
});
