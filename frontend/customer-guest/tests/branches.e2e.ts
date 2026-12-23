import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { mockMapHost } from '../../tests/support/mapHost.mjs';

const api = '**/api/customers/branches';
const first = 'فرع الصالحية';
const second = 'فرع الحميدية';
const third = 'فرع باب شرقي';

// Owner 2026-12-22: the mobile and the landline each show their own line icon, known here by its library
// class, and are named for screen readers only. The visible number keeps its space; the tel: link has none.
const mobileIcon = 'lucide-smartphone';
const landlineIcon = 'tabler-icon-device-landline-phone';
async function expectCallLink(browser, directory, label: string, number: string, iconClass: string) {
  const link = directory.getByRole('link', label + ' ' + number);
  await expect(link).toHaveText(number);
  await expect(link).toHaveAttribute('href', 'tel:' + number.replaceAll(' ', ''));
  const icon = await browser.evaluate((name: string) => {
    const svg = document.querySelector(`a[aria-label="${name}"]`)?.previousElementSibling;
    return { classes: (svg?.getAttribute('class') ?? '').split(' '), hidden: svg?.getAttribute('aria-hidden') ?? '' };
  }, label + ' ' + number);
  expect(icon.classes).toContain(iconClass);
  expect(icon.hidden).toBe('true');
  return link.boundingBox();
}

// #368: a branch's landline, when it has one, is its own call link directly under the phone.
async function expectVisitLinks(browser, directory, phone: string, destination: string, landline?: string) {
  await expect(directory.getByRole('link')).toHaveCount(landline ? 3 : 2);
  const phoneBox = await expectCallLink(browser, directory, 'هاتف محمول', phone, mobileIcon);
  if (landline) {
    const landlineBox = await expectCallLink(browser, directory, 'هاتف أرضي', landline, landlineIcon);
    expect(landlineBox.y).toBeGreaterThanOrEqual(phoneBox.y + phoneBox.height);
  }
  const directions = directory.getByRole('link', 'الاتجاهات');
  await expect(directions).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=' + destination);
  await expect(directions).toHaveAttribute('target', '_blank');
}

test('a guest selects a single branch by pin or list and sees the Damascus status from the directory response', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  // The badge must follow the server's answer, not the device clock: flip one branch's status.
  let branches;
  let computed;
  await browser.route(api, async (route) => {
    const body = await (await route.fetch()).json();
    computed = body.branches[1].open;
    body.branches[1].open = !computed;
    branches = body.branches;
    await route.fulfill({ status: 200, json: body });
  });
  await app.open('/branches');
  const directory = screen.getByRole('region', 'الفروع');
  const pin = (name: string) => screen.getByRole('button', name, { exact: true });
  const row = (name: string) => directory.getByRole('button', name, { exact: false });
  await expect(directory.getByRole('article')).toHaveCount(3);
  expect(branches.map(branch => branch.name)).toEqual([first, second, third]);
  await expect(row(second)).toContainText(computed ? 'مغلق الآن' : 'مفتوح الآن');
  await expect(directory.getByRole('article')).toHaveCount(3);
  for (const [index, branch] of branches.entries()) {
    await expect(pin(branch.name)).toBeVisible();
    await expect(pin(branch.name)).toHaveText(String(index + 1));
    await expect(row(branch.name)).toContainText(String(index + 1));
    await expect(row(branch.name)).toContainText(branch.open ? 'مفتوح الآن' : 'مغلق الآن');
  }
  async function selected(name: string) {
    for (const branch of [first, second, third]) {
      await expect(pin(branch)).toHaveAttribute('aria-pressed', String(branch === name));
      await expect(row(branch)).toHaveAttribute('aria-expanded', String(branch === name));
    }
  }
  await selected(first);
  await expect(directory).toContainText('دمشق، شارع الصالحية، قرب ساحة عرنوس');
  await expect(directory).toContainText('المدخل من جهة السوق، بجانب ممر المشاة.');
  await expect(directory).toContainText('10:00 – 22:00');
  await expect(directory).toContainText('العطلة الأسبوعية، الجمعة');
  await expectVisitLinks(browser, directory, '+963 900000001', '33.5217%2C36.2929', '0112245001');
  await pin(second).press('Enter');
  await selected(second);
  await expect(directory).toContainText('10:00 – 18:00');
  await expectVisitLinks(browser, directory, '+963 900000002', '33.5116%2C36.3041');
  await row(third).tap();
  await selected(third);
  await expect(directory).toContainText('العطلة الأسبوعية، الأحد');
  await expectVisitLinks(browser, directory, '+963 900000003', '33.5087%2C36.3155');
});

test('the header switches to dark maps and English with Arabic fallback', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  await browser.emulateMedia({ colorScheme: 'light' });
  await app.open('/branches');
  const header = screen.getByRole('banner');
  await expect(screen.getByRole('button', first, { exact: true })).toBeVisible();
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  const dark = browser.waitForResponse('https://tiles.openfreemap.org/styles/dark');
  await header.getByRole('radio', 'Dark').tap();
  await dark;
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('heading', 'Our branches')).toBeVisible();
  await expect(screen.getByRole('button', 'Salihiyah Branch', { exact: true })).toBeVisible();
  const directory = screen.getByRole('region', 'Branches');
  await expect(directory).toContainText('Al Salihiyah Street, near Arnous Square, Damascus');
  await expect(directory).toContainText('Enter from the market side, beside the pedestrian entrance.');
  await expectCallLink(browser, directory, 'Mobile', '+963 900000001', mobileIcon);
  await expectCallLink(browser, directory, 'Landline', '0112245001', landlineIcon);
  await directory.getByRole('button', /^2 فرع الحميدية /).tap();
  await expect(directory).toContainText('دمشق القديمة، سوق الحميدية');
  await expect(directory).toContainText('في آخر السوق باتجاه الجامع الأموي.');
  await expect(directory.getByRole('link', 'Get directions')).toBeVisible();
});

test('branch details, phone and directions remain usable without the map host', async ({ app, browser, screen }) => {
  await mockMapHost(browser, { fail: true });
  await app.open('/branches');
  await expect(screen.getByRole('main').getByRole('status')).toHaveText('تعذّر تحميل الخريطة.');
  const directory = screen.getByRole('region', 'الفروع');
  await expectVisitLinks(browser, directory, '+963 900000001', '33.5217%2C36.2929', '0112245001');
  await directory.getByRole('button', /^2 فرع الحميدية /).tap();
  await expect(directory).toContainText('دمشق القديمة، سوق الحميدية');
  await expectVisitLinks(browser, directory, '+963 900000002', '33.5116%2C36.3041');
});

// #179: the map's code is the heaviest part of the page, so the list does not wait for it.
test('the branch list is ready before the code of the map, whose place is kept', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await mockMapHost(browser);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await browser.route('**/shared/BranchMap.jsx*', async (route) => {
    await held;
    await route.continue();
  });
  await app.open('/branches');
  const directory = screen.getByRole('region', 'الفروع');
  // From the top of the document: choosing a branch scrolls smoothly.
  const listTop = () => browser.evaluate(() => Math.round(document.querySelector('[id^="branch-"]')!.getBoundingClientRect().top + window.scrollY));
  await expect(directory.getByRole('article')).toHaveCount(3);
  await directory.getByRole('button', /^2 فرع الحميدية /).tap();
  await expect(directory).toContainText('دمشق القديمة، سوق الحميدية');
  const before = await listTop();
  release();
  const pin = screen.getByRole('button', second, { exact: true });
  await expect(pin).toBeVisible();
  // The map opens with the branch chosen while it was loading, and the list has not moved.
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  expect(await listTop()).toBe(before);
});

test('branches stay usable when the code of the map does not load', async ({ app, browser, screen }) => {
  await browser.route('**/shared/BranchMap.jsx*', (route) => route.abort());
  await app.open('/branches');
  await expect(screen.getByRole('main').getByRole('status')).toHaveText('تعذّر تحميل الخريطة.');
  await expectVisitLinks(browser, screen.getByRole('region', 'الفروع'), '+963 900000001', '33.5217%2C36.2929', '0112245001');
});

test('a tile that fails after the map loads leaves the map and its pins in place', async ({ app, browser, screen }) => {
  // Story 20: a phone in the street can drop one tile; MapLibre asks for it again on the next pan.
  const tiles = { down: false, aborted: 0 };
  await mockMapHost(browser, { tiles });
  await app.open('/branches');
  const pin = screen.getByRole('button', first, { exact: true });
  await expect(pin).toBeVisible();
  tiles.down = true;
  // Zoom out past the source's tile zoom, so the view needs tiles it has not loaded yet.
  for (let step = 0; step < 3; step++) await screen.getByRole('button', 'تصغير').tap();
  for (let wait = 0; tiles.aborted === 0 && wait < 50; wait++) await new Promise(resolve => setTimeout(resolve, 100));
  expect(tiles.aborted).toBeGreaterThan(0);
  await new Promise(resolve => setTimeout(resolve, 1000));
  await expect(screen.getByText('تعذّر تحميل الخريطة.')).toHaveCount(0);
  await expect(pin).toBeVisible();
});

test('an empty directory is distinct from a failed request and retry loads real branches', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  await browser.route(api, route => route.fulfill({ json: { branches: [] } }));
  await app.open('/branches');
  const main = screen.getByRole('main');
  await expect(main.getByRole('status')).toHaveText('لا توجد فروع للعرض حالياً.');
  await browser.unroute(api);
  await browser.route(api, route => route.fulfill({ status: 503, json: {} }));
  await browser.reload();
  // ADR 0034: the failure is a card in place of the content, titled like the page's other cards.
  await expect(main.getByRole('alert').getByRole('heading', 'تعذّر تحميل الفروع.', { level: 2 })).toBeVisible();
  await browser.unroute(api);
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('region', 'الفروع')).toContainText(first);
});

test('guests enter from desktop and mobile navigation, the footer and both Contact links', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  async function expectDirectory() {
    await expect(browser).toHaveURL('/branches');
    await expect(main.getByRole('heading', 'فروعنا', { level: 1 })).toBeVisible();
    await expect(main.getByRole('region', 'الفروع')).toContainText(first);
  }
  async function openSeventhItem(container) {
    const seventh = container.getByRole('navigation', 'التنقل الرئيسي').getByRole('link').nth(6);
    await expect(seventh).toHaveText('فروعنا');
    await seventh.tap();
    await expectDirectory();
  }
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await openSeventhItem(header);
  await expect(header.getByRole('link', 'فروعنا')).toHaveAttribute('aria-current', 'page');
  await app.open('/contact');
  await screen.getByRole('contentinfo').getByRole('link', 'فروعنا').tap();
  await expectDirectory();
  for (const label of ['عناوين فروعنا', 'ساعات دوام الفروع']) {
    await app.open('/contact');
    // #179: the store's email, phone and WhatsApp open the visitor's own program.
    for (const [name, href] of [
      ['info.damasceneart@gmail.com', 'mailto:info.damasceneart@gmail.com'],
      ['+963 11 224 2521', 'tel:+963112242521'],
      ['واتساب: +963 937 257 257', 'https://wa.me/963937257257'],
    ]) await expect(main.getByRole('link', name)).toHaveAttribute('href', href);
    await main.getByRole('link', label).tap();
    await expectDirectory();
  }
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/contact');
  await header.getByRole('button', 'فتح القائمة').tap();
  await openSeventhItem(screen.getByRole('dialog', 'القائمة'));
  await expect(screen.getByRole('button', first, { exact: true })).toBeVisible();
});

test('the chosen map pin and open branch card are visually paired', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await mockMapHost(browser);
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/branches');
  await screen.getByRole('button', second, { exact: true }).tap();
  await expect(screen.getByRole('link', 'هاتف محمول +963 900000002')).toBeVisible();
  await agent.assert(
    'The map and Arabic directory are side by side. On the map, the round marker labelled 2 is filled gold, while the markers labelled 1 and 3 are filled dark navy; the number badge beside فرع الحميدية in the list is the same gold as map marker 2. Only this branch is expanded, and its phone and الاتجاهات link are legible without overlapping the other rows.',
    { vision: 'only', timeout: 120_000 },
  );
});
