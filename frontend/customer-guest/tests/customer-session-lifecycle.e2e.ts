import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { askToSignIn, signInAs } from './support/account.ts';
import { accountButton, banner, cartLink, fromAccount, guestButton } from './support/header.ts';

type HeldCheck = {
  result: 'continue' | 'abort' | 'identity-change';
  seen: Promise<void>;
  released: Promise<void>;
  markSeen: () => void;
  release: () => void;
};

function createHeldCheck(result: HeldCheck['result']): HeldCheck {
  let markSeen = () => {};
  let release = () => {};
  return {
    result,
    seen: new Promise<void>((resolve) => { markSeen = resolve; }),
    released: new Promise<void>((resolve) => { release = resolve; }),
    markSeen: () => markSeen(),
    release: () => release(),
  };
}

/** Lets a test hold the next question about who is signed in, and answer it as it likes. */
async function holdChecks(browser: Browser) {
  let nextCheck: HeldCheck | null = null;
  await browser.route('**/api/customers/me', async (route) => {
    const heldCheck = nextCheck;
    if (heldCheck) {
      nextCheck = null;
      heldCheck.markSeen();
      await heldCheck.released;
      if (heldCheck.result === 'abort') {
        await route.abort();
        return;
      }
      if (heldCheck.result === 'identity-change') {
        const response = await route.fetch();
        const payload = await response.json() as { data: { user: { id: number | string } } };
        payload.data.user.id = `${payload.data.user.id}-other-identity`;
        await route.fulfill({ status: response.status, json: payload });
        return;
      }
    }
    await route.continue();
  });
  return {
    next: (result: HeldCheck['result']) => (nextCheck = createHeldCheck(result)),
    /** The customer comes back to the tab, and the server has not answered yet. */
    async onReturn(result: HeldCheck['result'] = 'continue') {
      const heldCheck = createHeldCheck(result);
      nextCheck = heldCheck;
      await browser.evaluate(() => { window.dispatchEvent(new Event('focus')); });
      await heldCheck.seen;
      return heldCheck;
    },
  };
}

type Kept = typeof window & { field?: HTMLInputElement; page?: HTMLElement };
/** Remembers the open field of the first name and the private page around it, to know them again. */
const keepField = (browser: Browser) => browser.evaluate(() => {
  const kept = window as Kept;
  kept.field = document.querySelector<HTMLInputElement>('input[name="first_name"]') ?? undefined;
  kept.page = document.querySelector<HTMLElement>('.private') ?? undefined;
});
/** What became of them. `reachable`: somebody can see the field or get into it. */
const keptField = (browser: Browser) => browser.evaluate(() => {
  const { field, page } = window as Kept;
  return {
    same: Boolean(field) && field === document.querySelector('input[name="first_name"]'),
    typed: field?.value ?? null,
    pageStays: page?.isConnected ?? false,
    reachable: Boolean(field?.isConnected) && (getComputedStyle(field!).visibility === 'visible' || !field!.closest('[inert]')),
  };
});

const checking = (screen: Screen) => screen.getByRole('main').getByText('جارٍ التحقق من الجلسة…');
const editName = (screen: Screen) => screen.getByRole('main').getByRole('region', 'بياناتك').getByRole('button', 'تعديل الاسم');
const signOut = async (screen: Screen) => {
  await fromAccount(screen, 'تسجيل الخروج');
  await expect(guestButton(screen)).toBeVisible({ timeout: 10_000 });
};

test('same-customer focus revalidation keeps the profile draft mounted', async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  let profileReads = 0;
  await browser.route('**/api/customers/profile', async (route) => {
    profileReads += 1;
    await route.continue();
  });
  const main = screen.getByRole('main');
  await askToSignIn(app, screen, '/account');
  await signInAs(screen, 'customer');

  await editName(screen).tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  const profileReadsBeforeCheck = profileReads;
  await firstName.fill('Draft during focus revalidation');
  await keepField(browser);
  const draft = { same: true, typed: 'Draft during focus revalidation', pageStays: true };
  const first = await checks.onReturn();
  try {
    await expect(checking(screen)).toBeVisible();
    expect(await keptField(browser)).toEqual({ ...draft, reachable: false });
  } finally {
    first.release();
  }
  await expect(firstName).toHaveValue('Draft during focus revalidation', { timeout: 10_000 });
  await expect(checking(screen)).toHaveCount(0);

  const outage = await checks.onReturn('abort');
  await expect(checking(screen)).toBeVisible();
  outage.release();
  await expect(main.getByRole('alert')).toContainText('تعذّر التحقق من الجلسة');
  expect(await keptField(browser)).toEqual({ ...draft, reachable: false });

  const retry = checks.next('continue');
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await retry.seen;
  await expect(checking(screen)).toBeVisible();
  retry.release();
  await expect(checking(screen)).toHaveCount(0);
  await expect(firstName).toHaveValue('Draft during focus revalidation', { timeout: 10_000 });
  expect(await keptField(browser)).toEqual({ ...draft, reachable: true });
  expect(profileReads).toBe(profileReadsBeforeCheck);

  await signOut(screen);
  expect(await keptField(browser)).toMatchObject({ same: false, pageStays: false });
  expect(await browser.evaluate(() => document.querySelector('.private') === null)).toBe(true);
});

test('coming back to the tab keeps the customer at the same place, in the same field', { session: 'customer' }, async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ status: 200, json: { data: { items_count: 7, subtotal: 0, discount: 0, total: 0, product_carts: [] } } }));
  const main = screen.getByRole('main');
  const place = () => browser.evaluate(() => Math.round(window.scrollY));

  await browser.setViewport({ width: 390, height: 500 });
  await app.open('/account');
  await editName(screen).tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await firstName.focus();
  await browser.evaluate(() => window.scrollTo({ top: document.activeElement!.getBoundingClientRect().top + window.scrollY - 200, behavior: 'instant' }));
  const left = await place();
  expect(left).toBeGreaterThan(100);

  const check = await checks.onReturn();
  await expect(checking(screen)).toBeVisible();
  check.release();
  await expect(checking(screen)).toHaveCount(0);
  await expect(firstName).toBeFocused();
  await expect.poll(place).toBe(left);

  // The header stays usable during the check, with its cart number: what the customer pressed there keeps the focus.
  const secondCheck = await checks.onReturn();
  await expect(checking(screen)).toBeVisible();
  await expect(cartLink(screen, 7)).toBeVisible();
  const menu = banner(screen).getByRole('button', 'القائمة');
  await menu.focus();
  secondCheck.release();
  await expect(checking(screen)).toHaveCount(0);
  await expect.poll(place).toBe(left);
  await expect(menu).toBeFocused();
});

test('a failed session check can be tried again while the product list is open', { session: 'customer' }, async ({ app, browser, screen }) => {
  let failing = false;
  await browser.route('**/api/customers/me', (route) => (failing ? route.abort() : route.continue()));
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await main.getByRole('button', /^واحد كما تصفه/).tap();
  const opener = main.getByRole('button', 'أو اختر من المتجر منتجاً يشبهه');
  await opener.tap();
  const list = screen.getByRole('dialog', 'من أي منتج نبدأ؟');
  const search = list.getByRole('searchbox', 'ابحث في المنتجات');
  await search.fill('box');

  failing = true;
  await browser.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  await expect(main.getByText('تعذّر التحقق من الجلسة، أعد المحاولة.')).toBeVisible();
  await expect(list).toHaveCount(0);
  failing = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();

  await expect(search).toHaveValue('box');
  await expect(search).toBeFocused();
  await list.getByRole('button', 'إغلاق').tap();
  await expect(list).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('a late cart summary cannot replace the next customer’s header count', async ({ app, browser, screen }) => {
  let markOldSummarySeen = () => {};
  const oldSummarySeen = new Promise<void>((resolve) => { markOldSummarySeen = resolve; });
  let releaseOldSummary = () => {};
  const oldSummaryReleased = new Promise<void>((resolve) => { releaseOldSummary = resolve; });
  let markOldSummaryHandled = () => {};
  const oldSummaryHandled = new Promise<void>((resolve) => { markOldSummaryHandled = resolve; });
  let holdFirstSummary = true;

  await browser.route('**/api/customers/cart-summary', async (route) => {
    if (route.request.method !== 'GET' || !holdFirstSummary) {
      await route.continue();
      return;
    }

    holdFirstSummary = false;
    markOldSummarySeen();
    await oldSummaryReleased;
    try {
      await route.fulfill({ status: 200, json: { data: { items_count: 9, subtotal: 0, discount: 0, total: 0, product_carts: [] } } });
    } catch {
      // The app may abort the previous customer's request on sign-out.
    } finally {
      markOldSummaryHandled();
    }
  });

  await askToSignIn(app, screen, '/account');
  await signInAs(screen, 'stockCheckout');
  await oldSummarySeen;
  // The account closes an open list of the header when it arrives.
  await expect(screen.getByRole('main').getByRole('heading', /^أهلاً، /)).toBeVisible({ timeout: 10_000 });
  try {
    await signOut(screen);
    // Without opening the page anew, which would end the late request too.
    await fromAccount(screen, 'تسجيل الدخول');
    await signInAs(screen, 'customer');
    await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
    await expect(cartLink(screen, 0)).toBeVisible({ timeout: 10_000 });

    releaseOldSummary();
    await oldSummaryHandled;
    await browser.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await expect(cartLink(screen, 0)).toBeVisible({ timeout: 10_000 });
    await expect(cartLink(screen, 9)).toHaveCount(0, { timeout: 10_000 });
  } finally {
    releaseOldSummary();
  }
});

// The page and the header share one answer, and the test server renders every page twice at its start (StrictMode).
test('opening the cart and the favorites asks the server once for each', { session: 'customer' }, async ({ app, browser, screen }) => {
  const asked: string[] = [];
  const main = screen.getByRole('main');
  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  for (const path of ['cart-summary', 'wish-lists']) {
    await browser.route(`**/api/customers/${path}`, async (route) => {
      asked.push(path);
      await route.continue();
    });
  }
  await cartLink(screen, 0).tap();
  await expect(main.getByText('سلتك فارغة.')).toBeVisible({ timeout: 10_000 });
  await fromAccount(screen, 'المفضلة');
  await expect(main.getByText('Copper Tray')).toBeVisible({ timeout: 10_000 });
  expect(asked).toEqual(['cart-summary', 'wish-lists']);
});

test('a question over a private page closes while the session is unverified, and comes back at the same button', { session: 'customer' }, async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  const main = screen.getByRole('main');
  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^حذف العنوان: /).tap();
  const dialog = screen.getByRole('dialog', 'حذف العنوان');
  const remove = dialog.getByRole('button', 'نعم، احذفه');
  await expect(dialog).toBeVisible();
  await remove.focus();
  await browser.evaluate(() => { (window as typeof window & { question?: Element | null }).question = document.querySelector('dialog.dialog'); });
  const question = () => browser.evaluate(() => {
    const kept = (window as typeof window & { question?: HTMLDialogElement }).question;
    return { same: kept === document.querySelector('dialog.dialog'), open: kept?.open, reachable: !kept?.closest('[inert]') };
  });

  const heldCheck = await checks.onReturn();
  await expect(checking(screen)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(await question()).toEqual({ same: true, open: false, reachable: false });
  // Nothing holds the keyboard any more: the header, which stays usable, takes it.
  await cartLink(screen).focus();
  await expect(cartLink(screen)).toBeFocused();
  heldCheck.release();

  await expect(dialog).toBeVisible();
  expect(await question()).toEqual({ same: true, open: true, reachable: true });
  // The keyboard goes on from the button it was on, not from the top of the dialog.
  await expect(remove).toBeFocused();
  await dialog.getByRole('button', 'إبقاء العنوان').tap();
  await expect(dialog).toHaveCount(0);
  await expect(main.getByText('Bab Touma Street')).toBeVisible();
});

test('a late profile save cannot rename the customer who has since signed in', { session: 'customer' }, async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser), save = createHeldCheck('continue');
  const profile = '**/api/customers/profile';
  await browser.route(profile, async (route) => {
    if (route.request.method !== 'PUT') return route.continue();
    save.markSeen();
    await save.released;
    await route.fulfill({ json: { data: { profile: { first_name: 'Layla', last_name: 'Ali' } } } });
  });
  await app.open('/account');
  await editName(screen).tap();
  const main = screen.getByRole('main');
  await main.getByLabel('الاسم الأول').fill('Layla');
  await main.getByRole('button', 'حفظ التعديل').tap();
  await save.seen;
  try {
    const change = await checks.onReturn('identity-change');
    await expect(checking(screen)).toBeVisible();
    change.release();
    await expect(editName(screen)).toBeVisible();
    await expect(accountButton(screen, 'Rama')).toBeVisible();
    const answer = browser.waitForResponse(profile);
    save.release();
    await (await answer).json();
    await browser.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect(accountButton(screen, 'Rama')).toBeVisible();
    await editName(screen).tap();
    await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rama');
  } finally { save.release(); }
});

test('a sign-out in another tab supersedes a session check already in flight', { session: 'customer' }, async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  await app.open('/account');
  await expect(editName(screen)).toBeVisible();
  const earlier = await checks.onReturn();
  try {
    await expect(checking(screen)).toBeVisible();
    await browser.route('**/api/customers/me', (route) => route.fulfill({ status: 401, json: {} }));
    await browser.evaluate(() => {
      const channel = new BroadcastChannel('damascene-customer-session');
      channel.postMessage({ scope: 'customer' });
      channel.close();
    });
    await expect(guestButton(screen)).toBeVisible();
    const response = browser.waitForResponse('**/api/customers/me');
    earlier.release();
    // The superseded response is discarded before the app even reads its body.
    expect((await response).status).toBe(200);
    await browser.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect(guestButton(screen)).toBeVisible();
    await expect(editName(screen)).toHaveCount(0);
  } finally { earlier.release(); }
});

test('a change of account clears a pending assistant draft in this tab', { session: 'customer' }, async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  await app.open('/faq');
  await expect(accountButton(screen)).toBeVisible();
  await screen.getByRole('button', 'المساعد الذكي، Damascene Art').tap();
  const field = screen.getByRole('dialog', 'نافذة المساعد الذكي').getByLabel('اكتب سؤالك');
  await field.fill('مسودة خاصة');
  const change = await checks.onReturn('identity-change');
  change.release();
  await expect(field).toHaveValue('');
  await field.press('Escape');
  await expect(accountButton(screen, 'Rama')).toBeVisible();
});

test('a change of account removes the first customer’s photo from the open search', { session: 'customer' }, async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  await browser.route('**/api/visual-search', (route) => route.fulfill({ json: { results: [] } }));
  await app.open('/visual-search');
  await expect(accountButton(screen)).toBeVisible();
  await screen.getByRole('button', 'ليس عندك صورة؟ جرّب بصورة منّا').tap();
  const photo = screen.getByRole('main').getByRole('img', 'صورتك');
  await expect(photo).toBeVisible();
  const change = await checks.onReturn('identity-change');
  change.release();
  await expect(accountButton(screen, 'Rama')).toBeVisible();
  await expect(photo).toHaveCount(0);
  await expect(screen.getByRole('heading', 'ابحث بصورة')).toBeVisible();
});

test('a confirmed identity change replaces private content and logout clears the new identity', async ({ app, browser, screen }) => {
  const checks = await holdChecks(browser);
  const main = screen.getByRole('main');
  await askToSignIn(app, screen, '/account');
  await signInAs(screen, 'customer');
  await editName(screen).tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await firstName.fill('Identity one private draft');
  await keepField(browser);

  const identityChange = await checks.onReturn('identity-change');
  await expect(checking(screen)).toBeVisible();
  expect(await keptField(browser)).toEqual({ same: true, typed: 'Identity one private draft', pageStays: true, reachable: false });
  identityChange.release();
  await expect(checking(screen)).toHaveCount(0);

  await editName(screen).tap();
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  expect(await keptField(browser)).toMatchObject({ same: false, pageStays: false });

  await signOut(screen);
  expect(await browser.evaluate(() => document.querySelector('.private') === null)).toBe(true);
});
