import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { customerApi, damageShown, loadedPictures, sendPhotoAndWords, sendRestoration } from './support/restorationRequests.ts';

// #415: a restoration a customer sends to the store is a custom order that is called «طلب ترميم» on every
// staff screen, shows its named pictures in place of products and a budget, and is priced, decided and
// delivered like any other. The customer's side goes through the API (its page is #417); the restorations are
// seeded, because no engine runs in a stack.

afterEach(removeRealSizePhotos);

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

async function openIn(language: 'ar' | 'en', theme: 'light' | 'dark', { app, browser }, path: string, viewport = DESKTOP) {
  await browser.setViewport(viewport);
  await app.open(`/?restoration-requests=${language}`);
  await browser.evaluate(([chosen, look]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', look);
  }, [language, theme]);
  await app.open(path);
}

const sidewaysScroll = (browser) => browser.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** How far the card's first line (the label, the number and the age) runs past the card's edge. */
const cardLineOverflow = (browser, id: number) => browser.evaluate((number: string) => {
  const reference = [...document.querySelectorAll('article button span')].find((part) => part.textContent === number);
  const line = reference?.parentElement;
  if (!line) return null;
  const end = Math.max(...[...line.children].map((part) => part.getBoundingClientRect().right));
  return Math.max(0, Math.round(end - line.getBoundingClientRect().right));
}, `#${id}`);
const uniqueText = (label: string) => `${label} ${Date.now()}`;

test('the notification of a restoration opens its page with three named pictures and no products', { session: 'admin' }, async ({ app, browser, screen }) => {
  const note = uniqueText('سقطت ثلاث نجوم من زاوية الغطاء.');
  const id = await sendRestoration(await customerApi(app.baseUrl), { withProposal: true, note });

  await openIn('ar', 'light', { app, browser }, '/');
  await screen.getByRole('button', /^الإشعارات/).tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await popover.getByRole('button', { name: new RegExp(`طلب ترميم جديد #${id} `) }).first().tap();

  const main = screen.getByRole('main');
  const pictures = main.getByRole('region', 'صور الطلب');
  await expect(main.getByRole('navigation', 'مسار الصفحة').getByText(`طلب ترميم #${id}`)).toBeVisible({ timeout: 15_000 });
  await expect(main.getByText('طلب ترميم', { exact: true })).toBeVisible();
  expect(await loadedPictures(browser)).toEqual(['الصورة الأصلية', 'مكان الكسر', 'التصوّر المقترح']);
  expect(await damageShown(browser)).toEqual({ 'الصورة الأصلية': 'bare', 'مكان الكسر': 'outlined', 'التصوّر المقترح': 'whole' });
  await expect(pictures).not.toContainText('لا يوجد');
  await expect(main.getByRole('region', 'ملاحظة العميل')).toContainText(note);
  // A restoration has none of these, so the page does not name them.
  await expect(main.getByRole('table')).toHaveCount(0);
  await expect(main.getByText(/الميزانية|الكمية|الصورة المرجعية|طلب مخصص/)).toHaveCount(0);

  // The pictures enlarge together, each under its name, and the keyboard returns to where it was.
  const marked = pictures.getByRole('button', 'تكبير: مكان الكسر');
  await marked.tap();
  await expect(screen.getByRole('dialog', 'مكان الكسر')).toContainText('2 / 3 · مكان الكسر');
  await browser.keyboard.press('ArrowLeft');
  await expect(screen.getByRole('dialog', 'التصوّر المقترح')).toContainText('3 / 3 · التصوّر المقترح');
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(marked).toBeFocused();
});

test('a restoration goes from the board to the log like a custom order, under its own name', { session: 'admin' }, async ({ app, browser, screen }) => {
  const api = await customerApi(app.baseUrl);
  const note = uniqueText('الجزء الناقص قرب القفل.');
  const id = await sendRestoration(api, { withProposal: true, note });
  await openIn('ar', 'dark', { app, browser }, '/special-requests');
  const main = screen.getByRole('main');
  const card = (lane: string) => main.getByRole('region', lane).getByRole('article').filter({ hasText: note });
  const dialog = screen.getByRole('dialog');

  await expect(card('بانتظارنا')).toContainText('ترميم', { timeout: 15_000 });
  await expect(card('بانتظارنا')).not.toContainText(/مخصص|الكمية|الميزانية/);
  // It is counted and found with the custom orders.
  await main.getByRole('group', 'نوع الطلب').getByRole('button', /^المخصصة/).tap();
  await main.getByRole('searchbox', 'بحث في الطلبات').fill(note);
  await expect(main.getByRole('article')).toHaveCount(1);

  await card('بانتظارنا').getByRole('button', 'أرسل السعر للعميل').tap();
  await dialog.getByLabel(/^السعر \(\$\)/).fill('450');
  await expect(dialog.getByLabel(/^الرسالة إلى العميل/)).toHaveValue(new RegExp(`لطلب الترميم #${id}: \\$450`));
  await expect(dialog).not.toContainText('ميزانية');
  await dialog.getByRole('button', 'أرسل السعر').tap();
  await card('بانتظار العميل').getByRole('button', 'العميل وافق').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'تأكيد: العميل وافق').tap();
  await card('قيد التنفيذ').getByRole('button', 'تم الشحن').tap({ timeout: 15_000 });
  // A button that just took another's place ignores presses for a moment (useSettledPress).
  await expect(card('قيد التنفيذ')).toContainText('تم الشحن', { timeout: 15_000 });
  await browser.reload();
  await card('قيد التنفيذ').getByRole('button', 'تم التسليم').tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'تأكيد التسليم').tap();
  const notice = main.getByRole('status').filter({ hasText: `#${id}` });
  await expect(notice).toContainText(`سُلّم طلب الترميم #${id}`, { timeout: 15_000 });

  await notice.getByRole('button', 'فتح السجلّ').tap();
  const delivered = main.getByRole('region', 'السجلّ').getByRole('listitem').filter({ hasText: note }).filter({ hasText: 'قُبض عند التسليم' });
  await expect(delivered).toContainText('$450', { timeout: 15_000 });
  await expect(delivered).toContainText('ترميم');
  await expect(delivered).toContainText(`#${id}`);

  // The customer reads the price under the same name.
  const { conversations } = (await (await api('/api/customers/support-conversations')).json()).data;
  expect(conversations.map((talk: { subject: string }) => talk.subject)).toContain(`طلب ترميم #${id}`);
});

test('an English phone says that a restoration has no proposal', { session: 'admin' }, async ({ app, browser, screen }) => {
  const id = await sendRestoration(await customerApi(app.baseUrl), { withProposal: false });
  await openIn('en', 'dark', { app, browser }, '/special-requests', PHONE);
  const main = screen.getByRole('main');
  // By the button's name: in a card's bare text «#1» and «2 min. ago» read «#12».
  const card = main.getByRole('button', { name: new RegExp(`#${id} `) });
  await expect(card).toContainText('Restoration request', { timeout: 15_000 });
  await expect(card).toContainText('The customer wrote no note');
  expect(await sidewaysScroll(browser)).toBe(0);
  // The board's three columns are narrower than a phone just above the width where they become one.
  for (const width of [PHONE.width, 800, 1024]) {
    await browser.setViewport({ width, height: PHONE.height });
    expect([width, await cardLineOverflow(browser, id)]).toEqual([width, 0]);
  }
  await browser.setViewport(PHONE);
  await card.tap();

  const pictures = main.getByRole('region', 'Request pictures');
  await expect(main.getByRole('navigation', 'Breadcrumb').getByText(`Restoration request #${id}`)).toBeVisible({ timeout: 15_000 });
  expect(await loadedPictures(browser)).toEqual(['Original photo', 'Damaged area']);
  await expect(pictures).toContainText('There is no proposed restoration for this request.');
  await expect(main.getByRole('region', 'Customer note')).toContainText('The customer wrote no note');
  expect(await sidewaysScroll(browser)).toBe(0);
});

test('a photo with words says what the customer did not send', { session: 'admin' }, async ({ app, browser, screen }) => {
  const note = uniqueText('انكسرت الزاوية العليا، ولا أعرف كيف أحدّد المكان على الصورة.');
  const id = await sendPhotoAndWords(await customerApi(app.baseUrl), note);
  await openIn('ar', 'light', { app, browser }, `/special-requests?request=${id}`);
  const main = screen.getByRole('main');
  const pictures = main.getByRole('region', 'صور الطلب');
  await expect(main.getByRole('region', 'ملاحظة العميل')).toContainText(note, { timeout: 15_000 });
  expect(await loadedPictures(browser)).toEqual(['الصورة الأصلية']);
  await expect(pictures).toContainText('لم يحدّد مكان الكسر على الصورة، ولا يوجد تصوّر مقترح.');
  await pictures.getByRole('button', 'تكبير: الصورة الأصلية').tap();
  await expect(screen.getByRole('dialog', 'الصورة الأصلية').getByRole('button')).toHaveCount(1);
});

test('the daily log and a new conversation call a restoration by its name', { session: 'admin' }, async ({ app, browser, screen }) => {
  const note = uniqueText('The lid lost its corner in a fall.');
  const id = await sendPhotoAndWords(await customerApi(app.baseUrl), note);
  await openIn('en', 'light', { app, browser }, '/daily-log?section=requests');
  const main = screen.getByRole('main');
  await main.getByRole('searchbox').fill('Restoration request');
  const row = main.getByRole('table').getByRole('row').filter({ hasText: note });
  await expect(row).toContainText('Restoration request', { timeout: 15_000 });
  await row.getByRole('button', `#${id}`).tap();
  await expect(screen.getByRole('dialog', 'Entry details')).toContainText('Restoration request');

  await app.open(`/special-requests?request=${id}`);
  await main.getByRole('button', 'Message the customer on the site').tap({ timeout: 15_000 });
  const start = screen.getByRole('dialog', 'New support thread');
  await expect(start.getByText(`Restoration request #${id}`)).toBeVisible({ timeout: 15_000 });
  await start.getByLabel('Initial support message').fill('Could you send one more photo of the corner?');
  await start.getByRole('button', 'Start thread').tap();
  await expect(start).toBeHidden({ timeout: 15_000 });
  await expect(main.getByText(`Restoration request #${id}`).first()).toBeVisible({ timeout: 15_000 });
});
