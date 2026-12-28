import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #243 13c: the QR label PDF embeds IBM Plex Sans Arabic from the app's own files. With Google Fonts unreachable
// (a shop without internet, or a blocked CDN), «تنزيل PDF للمطبعة» and «طباعة» still make the PDF.
test('QR label download and print work with Google Fonts blocked', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const blocked: string[] = [];
  // Installed before the first export of this page load: react-pdf keeps a font once it has fetched it.
  await browser.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
    blocked.push(route.request.url);
    await route.abort();
  });

  await app.open('/products');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  // The download link and the print frame keep their PDF here, so the test can read what was made.
  await browser.evaluate(() => {
    const record = window as unknown as { __qrDownloads: string[] };
    record.__qrDownloads = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function clickLink(this: HTMLAnchorElement) {
      if (this.download) {
        record.__qrDownloads.push(this.href);
        return;
      }
      click.call(this);
    };
  });
  const pdfStartsAndEmbedsPlex = (href: string) => browser.evaluate(async (url: string) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const text = new TextDecoder('latin1').decode(bytes);
    return `${text.startsWith('%PDF') ? 'pdf' : 'not a pdf'} ${/IBMPlexSansArabic/.test(text) ? 'with Plex' : 'without Plex'}`;
  }, href);

  // Earlier flows can add products without a QR code at the top of the catalog.
  const qrPicks = main.getByRole('button', /^تحديد ملصق QR للمنتج /, { disabled: false });
  await expect(qrPicks.first()).toBeVisible({ timeout: 15_000 });
  await qrPicks.nth(0).tap();
  await qrPicks.nth(1).tap();
  const qrSelection = main.getByRole('region', 'تحديد ملصقات QR');
  await qrSelection.getByRole('button', 'مراجعة وطباعة (2)').tap();
  const qrReview = screen.getByRole('dialog', 'طباعة ملصقات QR لعدة منتجات (4 ملصقات)');
  const toasts = screen.getByRole('region', 'الإشعارات').getByRole('alert');

  await qrReview.getByRole('button', 'تنزيل PDF للمطبعة').tap();
  await expect(toasts.filter({ hasText: 'جهزت ملصقات QR.' })).toHaveCount(1, { timeout: 30_000 });
  await expect(toasts.filter({ hasText: 'تعذّر إنشاء ملف الملصقات' })).toHaveCount(0);
  const downloads = await browser.evaluate(() => (window as unknown as { __qrDownloads: string[] }).__qrDownloads);
  expect(downloads).toHaveLength(1);
  expect(await pdfStartsAndEmbedsPlex(downloads[0])).toBe('pdf with Plex');

  await expect(qrReview).toHaveCount(0);
  await qrSelection.getByRole('button', 'مراجعة وطباعة (2)').tap();
  await qrReview.getByRole('button', 'طباعة').tap();
  const printFrame = () => browser.evaluate(() => (document.querySelector('iframe[title="معاينة طباعة ملصقات QR"]') as HTMLIFrameElement | null)?.src ?? '');
  await expect.poll(printFrame, { timeout: 30_000, message: 'the print frame holds the PDF' }).toMatch(/^blob:/);
  await expect(toasts.filter({ hasText: 'تعذّر إنشاء ملف الملصقات' })).toHaveCount(0);
  expect(await pdfStartsAndEmbedsPlex(await printFrame())).toBe('pdf with Plex');

  // The fonts came from the app itself: nothing reached Google, and the font files answered.
  expect(blocked.filter((url) => /plex/i.test(url))).toEqual([]);
  const fontStatus = await browser.evaluate(async () => {
    const response = await fetch('/fonts/IBMPlexSansArabic-SemiBold.ttf');
    const type = response.headers.get('content-type') ?? '';
    return response.ok && !type.includes('text/html') ? 'served' : `status ${response.status} ${type}`;
  });
  expect(fontStatus).toBe('served');
});
