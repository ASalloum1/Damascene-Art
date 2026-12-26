import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { countWords } from '../../shared/countWords.mjs';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';

test('counted transfers keep both sides and each batch separate across Damascus midnight', { session: 'admin' }, async ({ app, screen }) => {
  await app.open('/daily-log?date=2024-06-10');
  const main = screen.getByRole('main');
  const location = main.getByLabel('الموقع');
  const transfers = main.getByRole('button', /^النقل بين المتاجر/);
  const table = main.getByRole('table', 'النقل بين المتاجر');
  const rows = table.getByRole('row');
  const search = main.getByRole('searchbox');
  const totals = async (incoming: number, outgoing: number) => {
    await expect(main.getByText(`الوارد ${countWords('piece', incoming)}`, { exact: true })).toBeVisible();
    await expect(main.getByText(`الصادر ${countWords('piece', outgoing)}`, { exact: true })).toBeVisible();
  };
  await location.selectOption('المستودع المركزي');
  await expect(transfers).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(4);
  await totals(10, 4);
  const sent = rows.nth(1);
  await expect(sent).toContainText('11:59 م');
  await expect(sent).toContainText('Inlaid mirror');
  await expect(sent).toContainText('إلى Damascene Art Downtown');
  await expect(sent).toContainText('تحويل صادر');
  const reference = await sent.getByRole('button').textContent();
  expect(reference).toMatch(/^TR-\d+$/);
  const inbound = await rows.nth(2).getByRole('button').textContent();
  expect(inbound).toMatch(/^TR-\d+$/);
  expect(inbound).not.toBe(reference);
  for (const [index, time, quantity] of [[2, '02:10 م', '7'], [3, '01:05 م', '3']] as const) {
    const batch = rows.nth(index);
    await expect(batch).toContainText('من Damascene Art Coast');
    await batch.getByRole('button', inbound).tap();
    const dialog = screen.getByTestId('entry-panel');
    await expect(dialog).toContainText(time);
    await expect(dialog).toContainText('تحويل وارد');
    await expect(dialog.getByRole('row').filter({ hasText: 'Wooden Box' })).toContainText(quantity);
    await expect(dialog.getByText(quantity, { exact: true })).toBeVisible();
    await expect(dialog).toContainText('Admin User');
    await dialog.getByRole('button', 'إغلاق').tap();
  }

  await location.selectOption('كل المواقع');
  await expect(rows).toHaveCount(7);
  await totals(14, 14);
  await search.fill('Downtown');
  await expect(rows).toHaveCount(2);
  await totals(0, 4);
  await search.fill('Wooden Box');
  await expect(rows).toHaveCount(5);
  await totals(10, 10);
  await search.fill(reference);
  await expect(rows).toHaveCount(3);
  await totals(4, 4);
  const pair = async (time: string, units: string) => {
    for (const [kind, site, other] of [
      ['تحويل وارد', 'Damascene Art Downtown', 'من المستودع المركزي'],
      ['تحويل صادر', 'المستودع المركزي', 'إلى Damascene Art Downtown'],
    ]) {
      const row = rows.filter({ hasText: kind });
      await expect(row.getByRole('cell').nth(0)).toHaveText(time);
      await expect(row).toContainText(other);
      await expect(row.getByRole('cell').nth(3)).toHaveText(site);
      await expect(row.getByRole('cell').nth(4)).toHaveText(units);
      await expect(row.getByRole('button')).toHaveText(reference);
    }
  };
  await pair('11:59 م', '4');
  await main.getByRole('button', 'ملخّص القسم').tap();
  const summary = screen.getByRole('dialog', 'النقل بين المتاجر');
  await expect(summary).toContainText('الوارد 14 قطعة');
  await expect(summary).toContainText('الصادر 14 قطعة');
  await summary.getByRole('button', 'إغلاق').tap();
  await expect(search).toHaveValue(reference);

  await location.selectOption('Damascene Art Downtown');
  await expect(rows).toHaveCount(2);
  await totals(4, 0);
  await main.getByRole('button', /^توريد المخزون/).tap();
  const intake = main.getByRole('table', 'توريد المخزون');
  await expect(intake.getByRole('row')).toHaveCount(2);
  await expect(intake).toContainText('Wooden Box');
  await expect(main.getByText('المجموع 3 قطع')).toBeVisible();
  await transfers.tap();
  await location.selectOption('كل المواقع');
  await main.getByLabel('التاريخ').fill('11/06/2024');
  await expect(rows).toHaveCount(3);
  await totals(6, 6);
  await pair('12:00 ص', '6');
  await rows.filter({ hasText: 'تحويل وارد' }).getByRole('button', reference).tap();
  const details = screen.getByTestId('entry-panel');
  await expect(details).toContainText('Store Manager One');
  await expect(details).toContainText('12:00 ص');
  await expect(details.getByText('6', { exact: true })).toBeVisible();
});

test('a transfer keeps its photo button at the start side of the product name', { session: 'admin' }, async ({ app, browser, screen }) => {
  for (const [language, button] of [['ar', 'عرض صور المنتج'], ['en', 'View product photos']]) {
    await app.open('/daily-log?date=2024-06-10&section=transfers');
    await browser.evaluate((value: string) => localStorage.setItem('damascene.auth.staff.language.v1', value), language);
    await app.open('/daily-log?date=2024-06-10&section=transfers');
    await screen.getByRole('main').getByRole('table').getByRole('row').filter({ hasText: 'Inlaid mirror' }).first().getByRole('button').tap();
    const details = screen.getByTestId('entry-panel');
    const photo = details.getByRole('button', button);
    await expect(photo).toBeVisible();
    const describedBy = await browser.evaluate(() => document.getElementById(
      document.querySelector('[data-testid="entry-panel"] tbody button')?.getAttribute('aria-describedby') ?? '')?.textContent ?? null);
    expect.soft(describedBy).toBe('Inlaid mirror');
    await popupAtRest(browser);
    const [icon, name] = [await photo.boundingBox(), await details.getByText('Inlaid mirror', { exact: true }).boundingBox()];
    const boxes = JSON.stringify({ language, icon, name });
    if (language === 'ar') expect.soft(icon!.x, boxes).toBeGreaterThanOrEqual(name!.x + name!.width);
    else expect.soft(icon!.x + icon!.width, boxes).toBeLessThanOrEqual(name!.x);
  }
});
