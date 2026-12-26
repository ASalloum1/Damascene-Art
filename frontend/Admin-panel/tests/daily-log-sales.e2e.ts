import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';

test('daily sales count each invoice and order once, with a full-day summary while searching', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/daily-log?date=2024-06-11');
  const main = screen.getByRole('main');
  const sections = main.getByRole('group', 'قسم السجل اليومي');
  await expect(sections.getByRole('button')).toHaveCount(5);
  const names = ['البيع والمرتجعات', 'المصاريف اليومية', 'الطلبات المخصصة والجملة', 'النقل بين المتاجر', 'توريد المخزون'];
  for (const [index, name] of names.entries()) {
    await expect(sections.getByRole('button').nth(index)).toContainText(name);
  }
  const table = main.getByRole('table', 'البيع والمرتجعات');
  await expect(table.getByRole('row')).toHaveCount(3);
  const online = table.getByRole('row').nth(1);
  await expect(online).toContainText('12:01 ص');
  await expect(online).toContainText('المتجر الإلكتروني');
  await expect(online).toContainText('$80');
  await expect(table.getByRole('row').nth(2)).toContainText('Damascene Art Downtown');
  await expect(table.getByRole('row').nth(2)).toContainText('$50');
  await expect(main.getByText('المبيعات $130')).toBeVisible();
  await expect(main.getByText('المرتجعات $0')).toBeVisible();

  const search = main.getByRole('searchbox');
  await search.fill('DA-349-SPLIT');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(main.getByText('المبيعات $80')).toBeVisible();
  const summary = main.getByRole('button', 'ملخّص القسم');
  await summary.press('Enter');
  const dialog = screen.getByRole('dialog', 'البيع والمرتجعات');
  await expect(dialog).toContainText('المبيعات $130');
  await expect(dialog).toContainText('بيع أونلاين $80');
  await expect(dialog).toContainText('بيع حضوري $50');
  await expect(dialog).toContainText('يشمل كل حركات اليوم، وليس نتائج البحث فقط.');
  await dialog.getByRole('button', 'إغلاق').tap();
  await expect(summary).toBeFocused();
  await expect(search).toHaveValue('DA-349-SPLIT');
  await search.fill('no match');
  await expect(main.getByRole('status')).toContainText('لا توجد حركات مطابقة للبحث');
  await expect(summary).toBeEnabled();
  await expect(main.getByText('المبيعات $0')).toBeVisible();

  const location = main.getByLabel('الموقع');
  await location.selectOption('Damascene Art Downtown');
  await expect(search).toHaveValue('');
  await expect(main.getByText('المبيعات $50')).toBeVisible();
  await expect(sections.getByRole('button')).toHaveCount(4);
  await expect(table.getByRole('columnheader', 'الموقع')).toHaveCount(0);
  await location.selectOption('كل المواقع');
  await sections.getByRole('button', 'الطلبات المخصصة والجملة').tap();
  await location.selectOption('المستودع المركزي');
  await expect(sections.getByRole('button')).toHaveCount(2);
  await expect(sections.getByRole('button', /^النقل بين المتاجر/)).toHaveAttribute('aria-pressed', 'true');
  await expect(browser).toHaveURL(/section=transfers/);
  await sections.getByRole('button', /^توريد المخزون/).tap();
  await location.selectOption('المتجر الإلكتروني');
  await expect(sections.getByRole('button', /^توريد المخزون/)).toHaveAttribute('aria-pressed', 'true');
  const params = new URL(await browser.url()).searchParams;
  expect(params.get('date')).toBe('2024-06-11');
  expect(params.get('section')).toBe('intake');
  expect(params.get('store_id')).toBe(await location.getByRole('option', 'المتجر الإلكتروني').getAttribute('value'));
  await browser.reload();
  await expect(sections.getByRole('button', /^توريد المخزون/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('status')).toContainText('لا توجد سجلات بهذا القسم');
  await expect(summary).toHaveCount(0);
});

test('changing scope hides stale rows, ignores a late response and retries the same day', { session: 'admin' }, async ({ app, browser, screen }) => {
  let release: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let continued: () => void;
  const settled = new Promise<void>(resolve => { continued = resolve; });
  let fail = true;
  await browser.route('**/api/admin/daily-log**', async route => {
    const day = new URL(route.request.url).searchParams.get('date');
    if (day === '2024-06-10') await held;
    if (day === '2024-06-09' && fail) {
      fail = false;
      return route.fulfill({ status: 500, json: { message: 'Unavailable' } });
    }
    await route.continue();
    if (day === '2024-06-10') continued!();
  });
  await app.open('/daily-log?date=2024-06-11');
  const main = screen.getByRole('main');
  const date = main.getByLabel('التاريخ');
  const summary = main.getByRole('button', 'ملخّص القسم');
  await expect(main.getByText('المبيعات $130')).toBeVisible();
  await main.getByRole('searchbox').fill('Mirror');
  // Simulate a transport that cannot cancel this one request. Keep the real server response.
  await browser.evaluate(() => {
    const fetch = window.fetch;
    window.fetch = (input, init) => String(input).includes('date=2024-06-10')
      ? fetch(input, { ...init, signal: undefined })
      : fetch(input, init);
  });
  await date.fill('10/06/2024');
  await expect(main.getByRole('status')).toContainText('جارٍ تحميل السجل');
  await expect(main.getByRole('table')).toHaveCount(0);
  await expect(summary).toHaveCount(0);
  await date.fill('11-6-2024');
  await expect(main.getByText('المبيعات $130')).toBeVisible();
  const late = browser.waitForResponse('**/api/admin/daily-log*2024-06-10*');
  release!();
  await settled;
  expect((await late).status).toBe(200);
  await browser.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
  await expect(main.getByText('المبيعات $130')).toBeVisible();
  await expect(main.getByText('DA-349-EARLY')).toHaveCount(0);

  await date.fill('09/06/2024');
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل السجل اليومي');
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('status')).toContainText('لا توجد سجلات بهذا القسم');
  await expect(date).toHaveValue('09/06/2024');
  await expect(summary).toHaveCount(0);
  await date.fill('11/06/2024');
  await expect(main.getByRole('searchbox')).toHaveValue('');
  await expect(main.getByText('المبيعات $130')).toBeVisible();
});

test('the default day stays implicit when changing the section or location', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/daily-log');
  const main = screen.getByRole('main');
  const location = main.getByLabel('الموقع');
  await expect(location.getByRole('option', 'المستودع المركزي')).toHaveCount(1);
  await main.getByRole('button', /^المصاريف اليومية/).tap();
  await expect(browser).toHaveURL(/section=expenses/);
  expect(new URL(await browser.url()).searchParams.has('date')).toBe(false);
  await location.selectOption('المستودع المركزي');
  await expect(browser).toHaveURL(/store_id=/);
  expect(new URL(await browser.url()).searchParams.has('date')).toBe(false);
});

test('a warehouse deep link waits for its location before offering sections', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/daily-log');
  const main = screen.getByRole('main');
  const warehouse = await main.getByRole('option', 'المستودع المركزي').getAttribute('value');
  let release: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await browser.route('**/api/admin/daily-log**', async route => {
    await held;
    await route.continue();
  });
  const chips = main.getByRole('group', 'قسم السجل اليومي').getByRole('button');
  try {
    await app.open(`/daily-log?store_id=${warehouse}`);
    await expect(main.getByRole('status')).toContainText('جارٍ تحميل السجل');
    await expect(chips).toHaveCount(0);
  } finally {
    release!();
  }
  await expect(chips).toHaveCount(2);
  await expect(chips.first()).toHaveText('النقل بين المتاجر');
});

// Soft assertions: a wrong button column is reported even when the names are off too.
async function expectPhotoColumn(browser, names: string[], state: { language: string, width: number }) {
  await popupAtRest(browser);
  const lines = await browser.evaluate((products: string[]) => {
    const dialog = document.querySelector('[data-testid="entry-panel"]')!;
    const terms = [...dialog.querySelectorAll('tbody th')];
    return products.map(product => {
      const term = terms.find(cell => cell.textContent?.includes(product))!;
      // The innermost bdi holds only the name; the button has no text of its own.
      const name = [...term.querySelectorAll('bdi')].filter(bdi => bdi.textContent === product).at(-1)!;
      const rtl = getComputedStyle(term).direction === 'rtl';
      const box = name.getBoundingClientRect();
      const button = term.querySelector('button');
      return { product, nameStart: rtl ? box.right : box.left, nameRows: name.getClientRects().length, button: button ? { describedBy: document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent ?? null, x: button.getBoundingClientRect().x, width: button.offsetWidth, height: button.offsetHeight } : null };
    });
  }, names);
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
  const buttons = lines.flatMap(line => line.button ? [line.button] : []);
  const context = JSON.stringify({ ...state, lines });
  expect.soft(spread(buttons.map(button => button.x)), `button x: ${context}`).toBeLessThanOrEqual(0.5);
  expect.soft(spread(lines.map(line => line.nameStart)), `name start: ${context}`).toBeLessThanOrEqual(0.5);
  expect.soft(new Set(buttons.map(button => `${button.width}x${button.height}`)).size, `button size: ${context}`).toBe(1);
  // Every button has the same label, so its description names the product.
  for (const line of lines) if (line.button) expect.soft(line.button.describedBy, `button description: ${context}`).toBe(line.product);
  return lines;
}

test('product photo buttons share one column and the names share one start edge', { session: 'admin' }, async ({ app, browser, screen }) => {
  // Two lines with gallery photos (one Latin, one Arabic) and one without, from E2EDailyLogPhotoLinesSeeder.
  const names = ['E2E Scene Gallery Product', 'Damascus Lantern', 'صينية نحاس'];
  for (const [language, width] of [['ar', 1440], ['ar', 390], ['en', 1440], ['en', 390]] as const) {
    await browser.setViewport({ width, height: 900 });
    await app.open('/daily-log?date=2024-06-04');
    await browser.evaluate((value: string) => localStorage.setItem('damascene.auth.staff.language.v1', value), language);
    await app.open('/daily-log?date=2024-06-04');
    const english = language === 'en';
    await screen.getByRole('table', english ? 'Sales and returns' : 'البيع والمرتجعات').getByRole('button', /^POS-\d+$/).tap();
    const details = screen.getByTestId('entry-panel');
    await expect(details.getByRole('button', english ? 'View product photos' : 'عرض صور المنتج')).toHaveCount(2);
    await expectPhotoColumn(browser, names, { language, width });
    await browser.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
  }
});

test('refused-parcel photo buttons share one column beside names with a condition', { session: 'admin' }, async ({ app, browser, screen }) => {
  // An intact and a damaged product, both with gallery photos, from E2EDailyLogPhotoParcelSeeder.
  const long = 'صينية نحاس دمشقية منقوشة يدوياً بزخارف نباتية وكتابات كوفية';
  // Their Arabic condition decided the line's direction, so each button once followed its own name.
  for (const width of [1440, 390]) {
    await browser.setViewport({ width, height: 900 });
    await app.open('/daily-log?date=2024-06-05');
    await screen.getByRole('table', 'البيع والمرتجعات').getByRole('button', 'DA-348-PARCEL').tap();
    const details = screen.getByTestId('entry-panel');
    await expect(details).toContainText('E2E Scene Gallery Product · سليمة');
    await expect(details).toContainText(`${long} · تالفة`);
    await expect(details.getByRole('button', 'عرض صور المنتج')).toHaveCount(2);
    const lines = await expectPhotoColumn(browser, ['E2E Scene Gallery Product', long], { language: 'ar', width });
    if (width === 390) expect(lines[1].nameRows).toBeGreaterThan(1);
    await browser.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
  }
});

test('a panel without photos keeps its product names under their column title', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/daily-log?date=2024-06-11');
  await screen.getByRole('table', 'البيع والمرتجعات').getByRole('button', 'DA-349-SPLIT').tap();
  const details = screen.getByTestId('entry-panel');
  await expect(details.getByText('Wooden Box', { exact: true })).toBeVisible();
  await expect(details.getByRole('button', 'عرض صور المنتج')).toHaveCount(0);
  await popupAtRest(browser);
  // Both start edges (the right, in Arabic) in one read. The innermost element with the text comes last.
  const [label, product] = await browser.evaluate((texts: string[]) => texts.map(text =>
    [...document.querySelectorAll('[data-testid="entry-products"] *')].filter(element => element.textContent === text).at(-1)!)
    .map(element => { const words = document.createRange(); words.selectNodeContents(element); return words.getBoundingClientRect().right; }), ['المنتج', 'Wooden Box']);
  expect(Math.abs(label - product), JSON.stringify({ label, product })).toBeLessThanOrEqual(0.5);
});
