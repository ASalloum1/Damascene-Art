import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { staffXsrfToken } from './support/staffSignIn';

test('all sites show distinct sales and return totals above the sales rows', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/daily-log?date=2024-06-11');
  const main = screen.getByRole('main');
  await expect(main.getByText('المبيعات $130')).toBeVisible();
  await agent.assert(
    'In the Arabic daily log with كل المواقع selected, the section header clearly pairs المبيعات with $130 and المرتجعات with $0. The table below shows two distinct sales, $80 online and $50 at Downtown, each aligned with its own location and reference.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the online sale details distinguish product quantity from the order amount', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/daily-log?date=2024-06-11');
  const table = screen.getByRole('table', 'البيع والمرتجعات');
  await table.getByRole('button', 'DA-349-SPLIT').tap();
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  await expect(details).toContainText('DA-349-SPLIT');
  await agent.assert(
    'The open تفاصيل الحركة dialog clearly identifies the online sale DA-349-SPLIT. A quantity of 2 is aligned with Wooden Box and the $80 amount appears on its own labeled line. The title and close button are legible against the header.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a sale opens the product gallery from the gold image button beside the item', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  // The shared gallery fixture has a single 8px image. Add the catalog photo for this sale.
  await app.open('/api/staff/me');
  await browser.evaluate(async (token: string) => {
    const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': token };
    const products = (await (await fetch('/api/admin/products', { headers })).json()).data.products;
    const mirror = products.find((item: { name: string }) => item.name === 'Mosaic Mirror');
    const photo = await fetch('/storage/mosaic-mirror.jpg');
    if (!photo.ok) throw new Error('Missing catalog photo for Mosaic Mirror');
    const body = new FormData();
    body.append('images[]', await photo.blob(), 'mirror.jpg');
    const response = await fetch(`/api/admin/products/${mirror.id}/images`, { method: 'POST', headers, body });
    if (!response.ok) throw new Error(`Adding the second mirror photo failed (${response.status})`);
  }, await staffXsrfToken(browser));

  await app.open('/daily-log?date=2024-06-11');
  await screen.getByRole('table', 'البيع والمرتجعات').getByRole('button', /^POS-\d+$/).tap();
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  await expect(details).toContainText('Wooden Box');
  await agent.assert(
    'In تفاصيل الحركة a small gold picture icon inside a gold outlined button sits beside Mosaic Mirror, at the start of its line: in this right-to-left dialog the button is on the right of the product name, toward the dialog\'s right edge, and the name follows it to the left. Wooden Box has no photo button. Both quantities are legible and separate from the button. The dialog\'s only edge line is one thin gold line along its top, directly above the dark navy title bar; its left, right and bottom edges show no border line.',
    { vision: 'only', timeout: 120_000 },
  );
  await details.getByRole('button', 'عرض صور المنتج').tap();
  const gallery = screen.getByRole('dialog', 'Mosaic Mirror');
  await gallery.getByRole('button', 'الصورة التالية').tap();
  await expect(gallery.getByRole('button', 'عرض الصورة 2')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => browser.evaluate(() => {
    const photo = document.querySelector<HTMLImageElement>('img[alt="Mosaic Mirror"]');
    return photo?.naturalWidth ? photo.getBoundingClientRect().width : 0;
  })).toBeGreaterThanOrEqual(480);

  // #348 owner note: the photo buttons share one column. Two of three lines have photos (E2EDailyLogPhotoLinesSeeder).
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await app.open('/daily-log?date=2024-06-04');
  await screen.getByRole('table', 'Sales and returns').getByRole('button', /^POS-\d+$/).tap();
  const lines = screen.getByRole('dialog', 'Entry details');
  await expect(lines.getByRole('button', 'View product photos')).toHaveCount(2);
  await agent.assert(
    'In the Entry details dialog, E2E Scene Gallery Product, Damascus Lantern and صينية نحاس are on separate rows. The two gold picture buttons stand in one vertical column, one exactly above the other at the same horizontal position, each to the left of its product name. Damascus Lantern has no button; an empty space of the same width stands in its place, so the left edges of these three product names line up on one vertical line, indented from the Time and Amount labels.',
    { vision: 'only', timeout: 120_000 },
  );
});
