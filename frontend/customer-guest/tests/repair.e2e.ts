import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import type { Locator } from 'e2e';
import { expect } from 'e2e';
import { signInAs } from './support/account.ts';
import { customerRequest } from './support/customer-api.ts';
import { accountButton } from './support/header.ts';
import { shown } from './support/still.ts';
import { trouble } from './support/toast.ts';

// «رمّم صندوقك» (/repair): a customer photographs a broken mosaic box, paints the broken place, sees how the box may look,
// and sends it to the store. The test stack has the real server and no engine, so a photo stays in line there. What the
// engine can answer is put into the list that the page reads.

const BOX = fileURLToPath(new URL('../public/repair/box.webp', import.meta.url));
const NO_PHOTO = fileURLToPath(new URL('../package.json', import.meta.url));
const LIST = /\/api\/customers\/restorations$/;
const PLACE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 125"><path d="M40 60h30v20H40z"/></svg>')}`;

const title = (main: Locator, name: string) => main.getByRole('heading', name, { level: 1 });

/** From the start of the page to the photo, as somebody who chooses a file. */
async function choosePhoto(main: Locator) {
  await expect(title(main, 'صوّر غطاء الصندوق من فوق')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^اختر صورة/).setInputFiles(BOX);
  await expect(title(main, 'لوّن مكان الكسر')).toBeVisible({ timeout: 15_000 });
}

/** One photo as the server lists it, as far as the engine has come with it. */
const photo = (facts: Record<string, unknown>) => ({
  id: 41, status: 'ready', reason: null, damage_share: null, width: 1120, height: 1400, photo_url: '/repair/box.webp', mask_url: PLACE,
  proposal_url: null, request_id: null, created_at: '2026-12-20T10:00:00Z', ...facts,
});
const LIMITS = { per_day: 5, left_today: 4, max_painted_share_of_picture: 0.6, large_damage_share: 0.3 };

/** The list says this from now on. The answer can change while the page is open. */
async function listSays(browser: Browser, now: () => { restorations: unknown[]; limits?: object }) {
  await browser.route(LIST, async (route) => {
    if (route.request.method !== 'GET') { await route.continue(); return; }
    await route.fulfill({ json: { message: 'ok', data: { limits: LIMITS, ...now() } } });
  });
}

test('a visitor sees what the repair does, and signing in leads to the photo', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/repair');
  await expect(title(main, 'رمّم صندوقك')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', '3 خطوات').getByRole('listitem')).toHaveCount(3);
  await main.getByRole('link', 'سجّل الدخول وصوّر صندوقك').tap();
  await signInAs(screen, 'customer');
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
  await expect(title(main, 'صوّر غطاء الصندوق من فوق')).toBeVisible({ timeout: 10_000 });
});

test('a customer paints the broken place with the keyboard, and the photo waits in line until it is deleted', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), show = main.getByRole('button', 'أظهر صندوقي مرمّماً');
  await app.open('/repair');
  await main.getByRole('button', 'صوّر صندوقك').tap();
  await expect(title(main, 'صوّر غطاء الصندوق من فوق')).toBeFocused();
  await main.getByRole('button', /^اختر صورة/).setInputFiles(NO_PHOTO);
  await expect(trouble(screen, 'لم نستطع فتح هذا الملف.')).toBeVisible({ timeout: 10_000 });
  await choosePhoto(main);

  // Nothing is painted yet, so nothing is sent.
  await show.tap();
  await expect(trouble(screen, 'لا شيء ملوّن في الصورة.')).toBeVisible();
  await main.getByRole('radio', 'مستطيل').press('Space');
  await main.getByRole('button', 'ضع مستطيلاً في وسط الصورة').press('Enter');
  const whole = main.getByRole('button', 'المستطيل كله، يتحرك بالأسهم');
  await expect(whole).toBeFocused();
  await expect(trouble(screen, 'لا شيء ملوّن في الصورة.')).toHaveCount(0);
  const before = await whole.boundingBox();
  for (let step = 0; step < 5; step += 1) await whole.press('ArrowLeft');
  await expect.poll(async () => (await whole.boundingBox())!.x).toBeLessThan(before!.x);

  // What was begun stays on the device, also after a reload.
  await browser.reload();
  await main.getByRole('button', 'أكمل ما بدأته').tap();
  await expect(title(main, 'لوّن مكان الكسر')).toBeVisible({ timeout: 10_000 });
  const sent = browser.waitForResponse(LIST, { timeout: 30_000 });
  await show.tap();
  expect((await sent).status).toBe(202);
  await expect(browser).toHaveURL(/\/repair\/\d+$/, { timeout: 10_000 });
  await expect(title(main, 'صورتك في الدور')).toBeVisible();
  await expect(main.getByRole('img', 'صورة صندوقك')).toBeVisible();

  // One photo at a time: the start of the page leads to the one that waits.
  await app.open('/repair');
  await main.getByRole('link', 'شاهد أين وصلت صورتك').tap();
  await expect(title(main, 'صورتك في الدور')).toBeVisible();
  await main.getByRole('button', 'احذف الصورة').tap();
  const asks = screen.getByRole('dialog', 'تحذف هذه الصورة؟');
  await asks.getByRole('button', 'احذف الصورة').tap();
  await expect(browser).toHaveURL('/repair');
  await expect(main.getByRole('button', 'صوّر صندوقك')).toBeVisible();
  expect((await customerRequest(browser, '/api/customers/restorations')).body.data.restorations).toEqual([]);
});

test('a customer who cannot paint describes the broken place, and the store gets the request', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), words = main.getByLabel('أين الكسر؟');
  await app.open('/repair?go=photo');
  await choosePhoto(main);
  await main.getByRole('button', 'لا أستطيع التلوين، أشرح الكسر بالكلام').tap();
  await expect(title(main, 'أرسل الصورة إلى المتجر')).toBeFocused();
  await main.getByRole('button', 'أرسل الطلب إلى المتجر').tap();
  await expect(main.getByText('اكتب أين الكسر، ولو بكلمتين.')).toBeVisible();
  await expect(words).toBeFocused();

  await words.fill('سقطت قطعتان من زاوية الغطاء، بجانب القفل.');
  // The first try does not arrive. The words stay, and the second try sends them.
  const asks = '**/api/customers/restoration-requests';
  await browser.route(asks, (route) => route.abort());
  await main.getByRole('button', 'أرسل الطلب إلى المتجر').tap();
  await expect(trouble(screen, 'لم يصل الطلب.')).toBeVisible();
  await expect(words).toHaveValue('سقطت قطعتان من زاوية الغطاء، بجانب القفل.');
  await browser.unroute(asks);
  await main.getByRole('button', 'أرسل الطلب إلى المتجر').tap();
  await expect(browser).toHaveURL(/\/repair\/sent\/\d+$/, { timeout: 15_000 });
  await expect(title(main, 'وصل طلبك إلى المتجر')).toBeVisible();

  const id = new URL(await browser.url()).pathname.split('/').at(-1);
  await main.getByRole('link', 'تابع طلبك').tap();
  const paper = main.getByRole('region', `ترميم #${id}`);
  await expect(paper).toBeVisible({ timeout: 10_000 });
  await expect(paper).toContainText('سقطت قطعتان من زاوية الغطاء، بجانب القفل.');
});

test('a finished picture stands beside the photo, and its corners, refusal and failure each have a way on', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let one = photo({ proposal_url: '/repair/box.webp', damage_share: 0.05 });
  await listSays(browser, () => ({ restorations: [one] }));

  await app.open('/repair/41');
  await expect(title(main, 'هكذا قد يبدو صندوقك')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('img', 'قبل: صورتك، ومكان الكسر معلّم عليها')).toBeVisible();
  await expect(main.getByRole('img', 'بعد: تصوّر مقترح للصندوق بعد الترميم')).toBeVisible();
  await expect(main.getByText('المكان المكسور كبير، لذلك قد يختلف الترميم الحقيقي أكثر من المعتاد.')).toHaveCount(0);
  await expect(main.getByRole('button', 'أرسلها إلى المتجر')).toBeVisible();

  // A large broken place says that the picture is less certain.
  one = photo({ proposal_url: '/repair/box.webp', damage_share: 0.35 });
  await browser.reload();
  await expect(main.getByText('المكان المكسور كبير، لذلك قد يختلف الترميم الحقيقي أكثر من المعتاد.')).toBeVisible({ timeout: 10_000 });

  // The lid was not found: with the keyboard all four corners stand there already, and the arrow keys move them.
  one = photo({ status: 'needs_corners' });
  await browser.reload();
  await expect(title(main, 'أين زوايا الغطاء؟')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'غطاء صندوقي له 4 زوايا').press('Enter');
  await main.getByRole('button', 'الزاوية 1، تتحرك بالأسهم').press('ArrowRight');
  let corners: number[][] = [];
  await browser.route('**/api/customers/restorations/41/corners', async (route) => {
    corners = JSON.parse(route.request.postData!).corners;
    one = photo({ status: 'queued' });
    await route.fulfill({ status: 202, json: { message: 'ok', data: { restoration: one } } });
  });
  await main.getByRole('button', 'أكمل تحضير الصورة').press('Enter');
  await expect(title(main, 'صورتك في الدور')).toBeFocused();
  expect(corners).toHaveLength(4);
  expect(corners.flat().every((part) => part >= 0 && part <= 1)).toBe(true);

  one = photo({ status: 'rejected', reason: 'image_unsuitable' });
  await browser.reload();
  await expect(title(main, 'لم نستطع ترميمه بالصورة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('لم نستطع أن نميّز الزخرفة في هذه الصورة. تساعدنا صورة من فوق، في ضوء أفضل.')).toBeVisible();
  await expect(main.getByRole('button', 'أرسل الصورة إلى المتجر كما هي')).toBeVisible();
  await expect(main.getByRole('link', 'جرّب صورة أخرى')).toHaveAttribute('href', '/repair?go=photo');

  // A failure on the side of the store: the same photo goes again, and the error stands beside the button.
  one = photo({ status: 'failed' });
  await browser.reload();
  await expect(title(main, 'تعطّل التحضير عندنا')).toBeVisible({ timeout: 10_000 });
  const again = main.getByRole('button', 'حضّر الصورة مرة ثانية');
  await browser.route('**/api/customers/restorations/41/retry', (route) => route.fulfill({ status: 409, json: { message: 'busy', code: 'restoration_in_progress' } }));
  await again.tap();
  await expect(trouble(screen, 'ما زلنا نحضّر صورتك السابقة.')).toBeVisible();
  await browser.unroute('**/api/customers/restorations/41/retry');
  await browser.route('**/api/customers/restorations/41/retry', async (route) => {
    one = photo({ status: 'queued' });
    await route.fulfill({ status: 202, json: { message: 'ok', data: { restoration: one } } });
  });
  await again.tap();
  await expect(title(main, 'صورتك في الدور')).toBeFocused();
});

test('a customer compares the proposed restoration with their photo and sees what to do next', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await listSays(browser, () => ({ restorations: [photo({ proposal_url: '/repair/box.webp', damage_share: 0.05 })] }));
  await app.open('/repair/41');
  await expect(title(main, 'هكذا قد يبدو صندوقك')).toBeVisible({ timeout: 10_000 });
  const pictures = main.getByRole('figure');
  await expect(pictures).toHaveCount(2);
  await expect(pictures.first()).toContainText('قبل');
  await expect(pictures.last()).toContainText('بعد تصوّر مقترح');
  await expect(main.getByRole('button', 'أرسلها إلى المتجر')).toBeVisible();
  await expect(main.getByRole('link', 'جرّب صورة أخرى')).toBeVisible();
  await shown(browser);
  await agent.assert(
    'This Arabic page reads right to left. The caption for the after photo calls it a proposed restoration. Judge the layout and legibility only. Is it easy to compare the same octagonal mosaic box before (right photo with a pale rectangular patch) and after (left photo with the pattern intact) side by side, and to tell apart the filled button for sending to the store and the outlined button for trying another photo, with each Arabic label clear and fully visible inside its button?',
    { vision: 'only', timeout: 120_000 },
  );
});

test('when the photos of the day are used up, the photo still goes to the store', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await listSays(browser, () => ({ restorations: [], limits: { ...LIMITS, left_today: 0 } }));
  await app.open('/repair');
  await expect(main.getByText(/حضّرنا لك 5 صور اليوم، وهذا حد اليوم\./)).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أرسل صورة إلى المتجر').tap();
  await expect(title(main, 'صوّر غطاء الصندوق من فوق')).toBeFocused();
  await main.getByRole('button', /^اختر صورة/).setInputFiles(BOX);
  await expect(title(main, 'أرسل الصورة إلى المتجر')).toBeVisible({ timeout: 15_000 });
});

test('photos that did not load say so on the page of the repair, and a retry brings them', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(LIST, (route) => route.abort());
  await app.open('/repair');
  await expect(trouble(screen, 'لم نستطع تحميل صورك السابقة.')).toBeVisible({ timeout: 10_000 });
  await browser.unroute(LIST);
  await listSays(browser, () => ({ restorations: [photo({ proposal_url: '/repair/box.webp' })] }));
  await main.getByRole('button', /^(حاول مجدداً|إعادة المحاولة)$/).tap();
  await expect(main.getByRole('region', 'صورك السابقة').getByRole('link', /^جاهزة لتراها/)).toHaveAttribute('href', '/repair/41');
});
