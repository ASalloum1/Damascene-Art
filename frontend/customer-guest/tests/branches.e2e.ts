import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Locator, Screen } from 'e2e';
import { mockMapHost } from '../../tests/support/mapHost.mjs';
import { STORE_CONTACT } from '../src/lib/contact';
import { banner, goTo, lookIn, openMenu, readIn } from './support/header.ts';

const { email, phone, whatsapp, instagram } = STORE_CONTACT;

const api = '**/api/customers/branches';
const pictures = '**/map/branches-*';
const first = 'فرع الصالحية';
const second = 'فرع الحميدية';
const third = 'فرع باب شرقي';

// Each branch tells its day in a card of its own, and all of them stand open. On the map each one is a sign with its name:
// first on a still picture (src/visit/Still.tsx), then on the live map, which takes the picture's place.
const card = (screen: Screen, name: string) => screen.getByRole('main').getByRole('article', name);
const cards = (screen: Screen) => screen.getByRole('main').getByRole('article');
const sign = (screen: Screen, name: string) => screen.getByRole('region', /^(الفروع على الخريطة|The branches on the map)$/).getByRole('button', name, { exact: true });
const mapState = (browser: Browser, state: 'loading' | 'ready' | 'failed') => expect(browser.locator('.vs-map')).toHaveAttribute('data-state', state, { timeout: 15_000 });

async function expectChosen(screen: Screen, name: string | null) {
  for (const branch of [first, second, third]) {
    await expect(sign(screen, branch)).toHaveAttribute('aria-pressed', String(branch === name));
    if (branch === name) await expect(card(screen, branch)).toHaveAttribute('data-chosen', 'true');
    else await expect(card(screen, branch)).not.toHaveAttribute('data-chosen', 'true');
  }
}

/** Owner 2026-12-22: the visible number keeps its space; the tel: link has none. A word beside it says which of the two it is. */
async function expectCallLink(branch: Locator, kind: string, number: string) {
  const line = branch.getByRole('listitem').filter({ hasText: kind }), link = line.getByRole('link');
  await expect(line).toHaveText(`${kind} ${number}`);
  await expect(link).toHaveText(number);
  await expect(link).toHaveAttribute('href', 'tel:' + number.replaceAll(' ', ''));
  return (await link.boundingBox())!;
}

// #368: a branch's landline, when it has one, is its own call link directly under the phone.
async function expectVisitLinks(screen: Screen, name: string, phone: string, destination: string, landline?: string) {
  const branch = card(screen, name);
  await expect(branch.getByRole('link')).toHaveCount(landline ? 3 : 2);
  const phoneBox = await expectCallLink(branch, 'هاتف محمول', phone);
  if (landline) {
    const landlineBox = await expectCallLink(branch, 'هاتف أرضي', landline);
    expect(landlineBox.y).toBeGreaterThanOrEqual(phoneBox.y + phoneBox.height);
  }
  const directions = branch.getByRole('link', `دلّني على الطريق ${name}`);
  await expect(directions).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=' + destination);
  await expect(directions).toHaveAttribute('target', '_blank');
}

test('a guest reads every branch, chooses one by its sign, and sees who is open from the directory response', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  // The word must follow the server's answer, not the device clock: flip one branch's status.
  let branches: { id: number; name: string; open: boolean }[] = [];
  await browser.route(api, async (route) => {
    const body = await (await route.fetch()).json();
    body.branches[1].open = !body.branches[1].open;
    branches = body.branches;
    await route.fulfill({ status: 200, json: body });
  });
  await app.open('/branches');
  await expect(cards(screen)).toHaveCount(3);
  expect(branches.map((branch) => branch.name)).toEqual([first, second, third]);
  await mapState(browser, 'ready');
  for (const { name, open } of branches) {
    await expect(card(screen, name)).toContainText(open ? 'مفتوح الآن' : 'مغلق الآن');
    await expect(card(screen, name)).not.toContainText(open ? 'مغلق الآن' : 'مفتوح الآن');
    // The sign of a branch that is open is lit.
    expect(await sign(screen, name).getAttribute('data-open') !== null).toBe(open);
  }
  const main = screen.getByRole('main'), openNow = branches.filter(({ open }) => open).map(({ name }) => name);
  await expect(main).toContainText(openNow.length === 0 ? 'كل الفروع مغلقة الآن.' : openNow.length === 3 ? 'كل الفروع مفتوحة الآن.' : `مفتوح الآن: ${openNow.join('، ')}`);

  await expectChosen(screen, null);
  for (const words of ['دمشق، شارع الصالحية، قرب ساحة عرنوس', 'المدخل من جهة السوق، بجانب ممر المشاة.', 'يفتح 10 صباحاً', 'يغلق 10 مساءً', 'العطلة الأسبوعية، الجمعة']) await expect(card(screen, first)).toContainText(words);
  await expectVisitLinks(screen, first, '+963 900000001', '33.5217%2C36.2929', '0112245001');
  await expect(card(screen, second)).toContainText('يغلق 6 مساءً');
  await expectVisitLinks(screen, second, '+963 900000002', '33.5116%2C36.3041');
  await expect(card(screen, third)).toContainText('العطلة الأسبوعية، الأحد');
  await expectVisitLinks(screen, third, '+963 900000003', '33.5087%2C36.3155');

  await sign(screen, second).press('Enter');
  await expectChosen(screen, second);
  await expect(browser).toHaveURL(`/branches?branch=${branches[1].id}`);
  await sign(screen, third).tap();
  await expectChosen(screen, third);
  // The address opens the same branch for somebody it was sent to.
  await browser.reload();
  await mapState(browser, 'ready');
  await expectChosen(screen, third);
});

test('the header switches to dark maps and English with Arabic fallback', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  await browser.emulateMedia({ colorScheme: 'light' });
  await app.open('/branches');
  await expect(sign(screen, first)).toBeVisible();
  await readIn(screen, 'en');
  const dark = browser.waitForResponse('https://tiles.openfreemap.org/styles/dark');
  await lookIn(screen, 'dark');
  await dark;
  await expect(screen.getByRole('heading', 'Our branches')).toBeVisible();
  await mapState(browser, 'ready');
  await expect(sign(screen, 'Salihiyah Branch')).toBeVisible();
  const english = card(screen, 'Salihiyah Branch');
  await expect(english).toContainText('Al Salihiyah Street, near Arnous Square, Damascus');
  await expect(english).toContainText('Enter from the market side, beside the pedestrian entrance.');
  await expect(english).toContainText('Opens 10 am, closes 10 pm');
  await expectCallLink(english, 'Mobile', '+963 900000001');
  await expectCallLink(english, 'Landline', '0112245001');
  const arabic = card(screen, second);
  await expect(arabic).toContainText('دمشق القديمة، سوق الحميدية');
  await expect(arabic).toContainText('في آخر السوق باتجاه الجامع الأموي.');
  await expect(arabic.getByRole('link', `Get directions ${second}`)).toBeVisible();
});

test('without the map host a picture of the map stays with its signs, and without that too the cards are enough', async ({ app, browser, screen }) => {
  const notice = screen.getByRole('main').getByRole('status').filter({ hasText: 'تعذّر تحميل الخريطة.' });
  await mockMapHost(browser, { fail: true });
  await app.open('/branches');
  await mapState(browser, 'failed');
  await expect(notice).toHaveCount(0);
  await sign(screen, second).tap();
  await expectChosen(screen, second);
  await expectVisitLinks(screen, second, '+963 900000002', '33.5116%2C36.3041');

  await browser.route(pictures, (route) => route.abort());
  await app.open('/branches');
  await expect(notice).toBeVisible({ timeout: 10_000 });
  await expect(sign(screen, first)).toHaveCount(0);
  await expectVisitLinks(screen, first, '+963 900000001', '33.5217%2C36.2929', '0112245001');
});

// Seen on 28 Dec 2026 with the real names: on a phone two signs ran over the edge of the map.
test('on a phone every sign lies whole on the map, at one place on the picture and on the live map', async ({ app, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  const read = (map: string) => browser.evaluate((within) => [...document.querySelectorAll<HTMLElement>(`${within} [data-branch]`)].map((one) => {
    const { left, right, bottom } = one.getBoundingClientRect();
    return { whole: left >= 0 && right <= innerWidth, foot: [Math.round((left + right) / 2), Math.round(bottom + scrollY)] };
  }), map);
  for (const language of ['ar', 'en'] as const) {
    await mockMapHost(browser, { fail: true });
    await app.open('/branches');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/branches');
    await mapState(browser, 'failed');
    const picture = await read('.vs-signs');
    expect(picture.map(({ whole }) => whole), language).toEqual([true, true, true]);
    await mockMapHost(browser);
    await app.open('/branches');
    await mapState(browser, 'ready');
    const live = await read('.maplibregl-map');
    expect(live.map(({ whole }) => whole), language).toEqual([true, true, true]);
    live.forEach(({ foot }, i) => foot.forEach((at, j) => expect(Math.abs(at - picture[i]!.foot[j]!), `${language}, sign ${i + 1}`).toBeLessThanOrEqual(2)));
  }
});

// #179: the map's code is the heaviest part of the page, so the cards do not wait for it.
test('the branches are ready before the code of the map, whose place is kept', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await mockMapHost(browser);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await browser.route('**/shared/BranchMap.jsx*', async (route) => {
    await held;
    await route.continue();
  });
  await app.open('/branches');
  // From the top of the document: choosing a branch scrolls smoothly.
  const cardTop = () => browser.evaluate(() => Math.round(document.querySelector('.vs-one')!.getBoundingClientRect().top + window.scrollY));
  await expect(cards(screen)).toHaveCount(3);
  await sign(screen, second).tap();
  await expectChosen(screen, second);
  const before = await cardTop();
  release();
  // The live map opens with the branch chosen on the picture, and the cards have not moved.
  await mapState(browser, 'ready');
  await expectChosen(screen, second);
  expect(await cardTop()).toBe(before);
});

test('branches stay usable when the code of the map does not load', async ({ app, browser, screen }) => {
  await browser.route('**/shared/BranchMap.jsx*', (route) => route.abort());
  await app.open('/branches');
  await mapState(browser, 'failed');
  await sign(screen, third).tap();
  await expectChosen(screen, third);
  await expectVisitLinks(screen, first, '+963 900000001', '33.5217%2C36.2929', '0112245001');
});

test('a tile that fails after the map loads leaves the map and its signs in place', async ({ app, browser, screen }) => {
  // Story 20: a phone in the street can drop one tile; MapLibre asks for it again on the next pan.
  const tiles = { down: false, aborted: 0 };
  await mockMapHost(browser, { tiles });
  await app.open('/branches');
  await mapState(browser, 'ready');
  await expect(sign(screen, first)).toBeVisible();
  tiles.down = true;
  // Zoom out past the source's tile zoom, so the view needs tiles it has not loaded yet.
  for (let step = 0; step < 3; step++) await screen.getByRole('button', 'تصغير').tap();
  for (let wait = 0; tiles.aborted === 0 && wait < 50; wait++) await new Promise(resolve => setTimeout(resolve, 100));
  expect(tiles.aborted).toBeGreaterThan(0);
  await new Promise(resolve => setTimeout(resolve, 1000));
  await mapState(browser, 'ready');
  await expect(sign(screen, first)).toBeVisible();
});

test('an empty directory is distinct from a failed request and retry loads real branches', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  await browser.route(api, route => route.fulfill({ json: { branches: [] } }));
  await app.open('/branches');
  const main = screen.getByRole('main');
  await expect(main).toContainText('لا توجد فروع للعرض حالياً.');
  await expect(main.getByRole('alert')).toHaveCount(0);
  await browser.unroute(api);
  await browser.route(api, route => route.fulfill({ status: 503, json: {} }));
  await browser.reload();
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل الفروع.');
  await expect(main).not.toContainText('لا توجد فروع للعرض حالياً.');
  await browser.unroute(api);
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(card(screen, first)).toBeVisible();
  await expect(main.getByRole('alert')).toHaveCount(0);
});

test('guests enter from desktop and mobile navigation, the footer and the Contact page', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  const main = screen.getByRole('main');
  async function expectDirectory() {
    await expect(browser).toHaveURL('/branches');
    await expect(main.getByRole('heading', 'فروعنا', { level: 1 })).toBeVisible();
    await expect(card(screen, first)).toBeVisible();
  }
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await goTo(screen, 'الفروع');
  await expectDirectory();
  await banner(screen).getByRole('button', 'تعرّف علينا').tap();
  await expect(banner(screen).getByRole('link', 'الفروع')).toHaveAttribute('aria-current', 'page');
  await app.open('/contact');
  await screen.getByRole('contentinfo').getByRole('link', 'فروعنا').tap();
  await expectDirectory();
  await app.open('/contact');
  // #179: the store's email, phone and WhatsApp open the visitor's own program. Instagram opens beside the page, as WhatsApp does.
  for (const [name, href] of [
    [email.text, email.href],
    [`اتصل بنا ${phone.text}`, phone.href],
    [`راسلنا على واتساب ${whatsapp.text}`, whatsapp.href],
    [instagram.text, instagram.href],
  ]) await expect(main.getByRole('link', name)).toHaveAttribute('href', href);
  for (const name of [`راسلنا على واتساب ${whatsapp.text}`, instagram.text]) {
    await expect(main.getByRole('link', name)).toHaveAttribute('target', '_blank');
    await expect(main.getByRole('link', name)).toHaveAttribute('rel', 'noreferrer');
  }
  await main.getByRole('link', 'عناوين فروعنا وساعات دوام الفروع').tap();
  await expectDirectory();
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/contact');
  await (await openMenu(screen)).getByRole('link', 'الفروع').tap();
  await expectDirectory();
  await expect(sign(screen, first)).toBeVisible();
});

test('the branches read as signs on a city map with a card for each below it', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await mockMapHost(browser, { fail: true }); // the picture of the map, which is the same on every run
  // Include the bottom of every card, even when a branch lists both a mobile and a landline.
  await browser.setViewport({ width: 1440, height: 1700 });
  await app.open('/branches');
  await mapState(browser, 'failed');
  await sign(screen, second).tap();
  await expectChosen(screen, second);
  await browser.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await agent.assert(
    'The page is titled فروعنا. Under the title lies a map of a city, and on it stand three separate signs, each with the Arabic name of a branch: فرع الصالحية, فرع الحميدية and فرع باب شرقي. The sign of فرع الحميدية has an outline around it and the other two have none. Below the map three cards stand side by side, each with the name of one of these branches as its largest text and the hours when it opens and closes. The card of فرع الحميدية has an outline around it and the other two have none. No sign covers another sign, and no text in a card overlaps other text.',
    { vision: 'only', timeout: 120_000 },
  );
});
