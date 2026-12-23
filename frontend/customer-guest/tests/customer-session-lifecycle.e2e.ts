import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { App, Screen } from 'e2e';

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

async function signInCustomer(
  app: App,
  screen: Screen,
  account: 'customer' | 'stockCheckout' = 'customer',
  openApp = true,
) {
  const customer = credentials.user(account);
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  if (openApp) await app.open('/');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('link', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
  return { header, main };
}

test('same-customer focus revalidation keeps the profile draft mounted', async ({ app, browser, screen }) => {
  let nextCheck: HeldCheck | null = null;
  let profileReads = 0;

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
  await browser.route('**/api/customers/profile', async (route) => {
    profileReads += 1;
    await route.continue();
  });

  const { header, main } = await signInCustomer(app, screen);

  await main.getByRole('region', 'المعلومات الشخصية').getByRole('button', 'تعديل').tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  const profileReadsBeforeCheck = profileReads;
  await firstName.fill('Draft during focus revalidation');
  const firstRevalidation = createHeldCheck('continue');
  nextCheck = firstRevalidation;
  await browser.evaluate(() => {
    const audit = window as typeof window & {
      profileDraftNode?: HTMLInputElement;
      profileWrapperNode?: HTMLElement;
    };
    audit.profileWrapperNode = document.querySelector<HTMLElement>('[data-customer-private-content]') ?? undefined;
    audit.profileDraftNode = document.querySelector<HTMLInputElement>('input[name="first_name"]') ?? undefined;
    window.dispatchEvent(new Event('focus'));
  });
  await firstRevalidation.seen;

  try {
    await expect(main.getByText('جارٍ التحقق من الجلسة...')).toBeVisible();
    const retainedDraft = await browser.evaluate(() => {
      const audit = window as typeof window & {
        profileDraftNode?: HTMLInputElement;
        profileWrapperNode?: HTMLElement;
      };
      const field = audit.profileDraftNode;
      const wrapper = audit.profileWrapperNode;
      return {
        connected: field?.isConnected ?? false,
        sameField: field === document.querySelector('input[name="first_name"]'),
        value: field?.value ?? null,
        wrapperConnected: wrapper?.isConnected ?? false,
        hidden: wrapper?.hidden ?? false,
        inert: wrapper?.hasAttribute('inert') ?? false,
        ariaHidden: wrapper?.getAttribute('aria-hidden') ?? null,
      };
    });
    expect(retainedDraft).toEqual({
      connected: true,
      sameField: true,
      value: 'Draft during focus revalidation',
      wrapperConnected: true,
      hidden: true,
      inert: true,
      ariaHidden: 'true',
    });
  } finally {
    firstRevalidation.release();
  }

  await expect(firstName).toHaveValue('Draft during focus revalidation', { timeout: 10_000 });
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toHaveCount(0);

  const outage = createHeldCheck('abort');
  nextCheck = outage;
  await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
  await outage.seen;
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toBeVisible();
  outage.release();
  await expect(main.getByRole('alert')).toContainText('تعذّر التحقق من الجلسة');
  const unavailableDraft = await browser.evaluate(() => {
    const audit = window as typeof window & {
      profileDraftNode?: HTMLInputElement;
      profileWrapperNode?: HTMLElement;
    };
    return {
      fieldConnected: audit.profileDraftNode?.isConnected ?? false,
      value: audit.profileDraftNode?.value ?? null,
      wrapperHidden: audit.profileWrapperNode?.hidden ?? false,
      wrapperInert: audit.profileWrapperNode?.hasAttribute('inert') ?? false,
      ariaHidden: audit.profileWrapperNode?.getAttribute('aria-hidden') ?? null,
    };
  });
  expect(unavailableDraft).toEqual({
    fieldConnected: true,
    value: 'Draft during focus revalidation',
    wrapperHidden: true,
    wrapperInert: true,
    ariaHidden: 'true',
  });

  const retry = createHeldCheck('continue');
  nextCheck = retry;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await retry.seen;
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toBeVisible();
  retry.release();
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toHaveCount(0);
  await expect(firstName).toHaveValue('Draft during focus revalidation', { timeout: 10_000 });
  const restoredDraft = await browser.evaluate(() => {
    const audit = window as typeof window & {
      profileDraftNode?: HTMLInputElement;
      profileWrapperNode?: HTMLElement;
    };
    const wrapper = audit.profileWrapperNode;
    return {
      connected: audit.profileDraftNode?.isConnected ?? false,
      sameField: audit.profileDraftNode === document.querySelector('input[name="first_name"]'),
      value: audit.profileDraftNode?.value ?? null,
      wrapperHidden: wrapper?.hidden ?? true,
      wrapperInert: wrapper?.hasAttribute('inert') ?? true,
      ariaHidden: wrapper?.getAttribute('aria-hidden') ?? null,
    };
  });
  expect(restoredDraft).toEqual({
    connected: true,
    sameField: true,
    value: 'Draft during focus revalidation',
    wrapperHidden: false,
    wrapperInert: false,
    ariaHidden: null,
  });
  expect(profileReads).toBe(profileReadsBeforeCheck);

  await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await header.getByRole('button', 'تسجيل الخروج').tap();
  await expect(header.getByRole('button', 'الدخول قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  const afterLogout = await browser.evaluate(() => ({
    oldFieldConnected: (window as typeof window & { profileDraftNode?: HTMLInputElement }).profileDraftNode?.isConnected ?? false,
    privateContentExists: document.querySelector('[data-customer-private-content]') !== null,
  }));
  expect(afterLogout).toEqual({ oldFieldConnected: false, privateContentExists: false });
});

test('coming back to the tab keeps the customer at the same place, in the same field', { session: 'customer' }, async ({ app, browser, screen }) => {
  let nextCheck: HeldCheck | null = null;
  await browser.route('**/api/customers/me', async (route) => {
    const heldCheck = nextCheck;
    if (heldCheck) {
      nextCheck = null;
      heldCheck.markSeen();
      await heldCheck.released;
    }
    await route.continue();
  });
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ status: 200, json: { data: { items_count: 7 } } }));
  const main = screen.getByRole('main');
  const checking = main.getByText('جارٍ التحقق من الجلسة...');
  const place = () => browser.evaluate(() => Math.round(window.scrollY));
  const returnToTab = async () => {
    const heldCheck = createHeldCheck('continue');
    nextCheck = heldCheck;
    await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
    await heldCheck.seen;
    await expect(checking).toBeVisible();
    return heldCheck;
  };

  await browser.setViewport({ width: 390, height: 500 });
  await app.open('/account');
  await main.getByRole('region', 'المعلومات الشخصية').getByRole('button', 'تعديل').tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await firstName.focus();
  await browser.evaluate(() => window.scrollTo({ top: document.activeElement!.getBoundingClientRect().top + window.scrollY - 200, behavior: 'instant' }));
  const left = await place();
  expect(left).toBeGreaterThan(100);

  const check = await returnToTab();
  check.release();
  await expect(checking).toHaveCount(0);
  await expect(firstName).toBeFocused();
  await expect.poll(place).toBe(left);

  // The header stays usable during the check, with its cart number: what the customer pressed there keeps the focus.
  const secondCheck = await returnToTab();
  await expect(screen.getByRole('banner').getByRole('link', 'السلة: 7 منتجات')).toBeVisible();
  const menu = screen.getByRole('banner').getByRole('button', 'فتح القائمة');
  await menu.focus();
  secondCheck.release();
  await expect(checking).toHaveCount(0);
  await expect.poll(place).toBe(left);
  await expect(menu).toBeFocused();
});

test('a failed session check can be tried again while the product list is open', { session: 'customer' }, async ({ app, browser, screen }) => {
  let failing = false;
  await browser.route('**/api/customers/me', (route) => (failing ? route.abort() : route.continue()));
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await main.getByRole('button', /^كميات لجهة أو شركة/).tap();
  const opener = main.getByRole('button', 'المنتج اختر منتجاً');
  await opener.tap();
  const list = screen.getByRole('dialog', 'اختر منتجاً');
  const search = list.getByRole('searchbox', 'ابحث في المنتجات');
  await search.fill('box');

  failing = true;
  await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(main.getByText('تعذّر التحقق من الجلسة، حاول مرة أخرى.')).toBeVisible();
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
      await route.fulfill({ status: 200, json: { data: { items_count: 9 } } });
    } catch {
      // The app may abort the previous customer's request on sign-out.
    } finally {
      markOldSummaryHandled();
    }
  });

  const header = screen.getByRole('banner');
  await signInCustomer(app, screen, 'stockCheckout');
  await oldSummarySeen;
  try {
    await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
    await header.getByRole('button', 'تسجيل الخروج').tap();
    await expect(header.getByRole('button', 'الدخول قائمة الحساب')).toBeVisible({ timeout: 10_000 });
    await signInCustomer(app, screen, 'customer', false);
    await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });

    releaseOldSummary();
    await oldSummaryHandled;
    await browser.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });
    await expect(header.getByRole('link', 'السلة: 9 منتجات')).toHaveCount(0, { timeout: 10_000 });
  } finally {
    releaseOldSummary();
  }
});

test('cart mount aborts its StrictMode replay request', async ({ app, browser, screen }) => {
  const { header, main } = await signInCustomer(app, screen);
  await browser.evaluate(() => {
    const audit = window as typeof window & { cartSummaryLifecycle?: { requests: number; aborted: number } };
    const originalFetch = window.fetch.bind(window);
    audit.cartSummaryLifecycle = { requests: 0, aborted: 0 };
    window.fetch = (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(rawUrl, window.location.href);
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (url.pathname === '/api/customers/cart-summary'
        && method === 'GET'
        && headers.get('X-Portal-Activity') !== 'passive') {
        audit.cartSummaryLifecycle!.requests += 1;
        init?.signal?.addEventListener('abort', () => {
          audit.cartSummaryLifecycle!.aborted += 1;
        }, { once: true });
      }
      return originalFetch(input, init);
    };
  });

  await header.getByRole('link', 'السلة فارغة').tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible();
  await expect(main.getByText('سلة المشتريات فارغة')).toBeVisible({ timeout: 10_000 });
  const lifecycle = await browser.evaluate(() => (
    (window as typeof window & { cartSummaryLifecycle?: { requests: number; aborted: number } }).cartSummaryLifecycle
  ));
  expect(lifecycle).toEqual({ requests: 2, aborted: 1 });
});

test('wishlist mount aborts its StrictMode replay request', async ({ app, browser, screen }) => {
  const { header, main } = await signInCustomer(app, screen);
  await browser.evaluate(() => {
    const audit = window as typeof window & { wishlistLifecycle?: { requests: number; aborted: number } };
    const originalFetch = window.fetch.bind(window);
    audit.wishlistLifecycle = { requests: 0, aborted: 0 };
    window.fetch = (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(rawUrl, window.location.href);
      if (url.pathname === '/api/customers/wish-lists'
        && (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase() === 'GET') {
        audit.wishlistLifecycle!.requests += 1;
        init?.signal?.addEventListener('abort', () => {
          audit.wishlistLifecycle!.aborted += 1;
        }, { once: true });
      }
      return originalFetch(input, init);
    };
  });

  await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await header.getByRole('link', 'المفضلة').tap();
  await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible();
  await expect(main.getByText('Copper Tray')).toBeVisible({ timeout: 10_000 });
  const lifecycle = await browser.evaluate(() => (
    (window as typeof window & { wishlistLifecycle?: { requests: number; aborted: number } }).wishlistLifecycle
  ));
  expect(lifecycle).toEqual({ requests: 2, aborted: 1 });
});

test('private confirmation portals stay hidden and release the focus trap while the session is unverified', { session: 'customer' }, async ({ app, browser, screen }) => {
  let nextCheck: HeldCheck | null = null;
  await browser.route('**/api/customers/me', async (route) => {
    const heldCheck = nextCheck;
    if (heldCheck) {
      nextCheck = null;
      heldCheck.markSeen();
      await heldCheck.released;
    }
    await route.continue();
  });
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await screen.getByRole('banner').getByRole('link', 'حسابي').tap();
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible();
  await main.getByRole('button', /^عناويني\s*1$/).tap();
  await expect(main.getByRole('heading', 'عناويني')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'تعديل عنوان Damascus').tap();
  await main.getByRole('button', 'حذف العنوان').tap();
  const dialog = screen.getByRole('dialog', 'حذف العنوان');
  await expect(dialog).toBeVisible();
  await browser.evaluate(() => {
    const audit = window as typeof window & { privateModalNode?: HTMLElement; privateDialogNode?: HTMLElement; focusedButton?: Element | null };
    audit.privateModalNode = document.querySelector<HTMLElement>('[data-customer-private-modal]') ?? undefined;
    audit.privateDialogNode = audit.privateModalNode?.querySelector<HTMLElement>('[role="dialog"]');
    audit.privateDialogNode?.querySelector('button:last-of-type')?.focus();
    audit.focusedButton = document.activeElement;
  });

  const heldCheck = createHeldCheck('continue');
  nextCheck = heldCheck;
  await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
  await heldCheck.seen;
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toBeVisible();
  const hiddenModal = await browser.evaluate(() => {
    const audit = window as typeof window & { privateModalNode?: HTMLElement; privateDialogNode?: HTMLElement };
    const root = audit.privateModalNode;
    const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(event);
    return {
      sameRoot: root === document.querySelector('[data-customer-private-modal]'),
      rootConnected: root?.isConnected ?? false,
      dialogConnected: audit.privateDialogNode?.isConnected ?? false,
      hidden: root?.hidden ?? false,
      inert: root?.hasAttribute('inert') ?? false,
      ariaHidden: root?.getAttribute('aria-hidden') ?? null,
      display: root ? getComputedStyle(root).display : null,
      bodyOverflow: document.body.style.overflow,
      tabPrevented: event.defaultPrevented,
    };
  });
  expect(hiddenModal).toEqual({
    sameRoot: true,
    rootConnected: true,
    dialogConnected: true,
    hidden: true,
    inert: true,
    ariaHidden: 'true',
    display: 'none',
    bodyOverflow: '',
    tabPrevented: false,
  });
  heldCheck.release();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', 'إبقاء العنوان')).toBeVisible();
  // The keyboard goes on from the button it was on, not from the top of the dialog.
  await expect.poll(() => browser.evaluate(() => {
    const { focusedButton } = window as typeof window & { focusedButton?: Element | null };
    return focusedButton instanceof HTMLButtonElement && document.activeElement === focusedButton;
  })).toBe(true);
  const restoredModal = await browser.evaluate(() => {
    const audit = window as typeof window & { privateModalNode?: HTMLElement; privateDialogNode?: HTMLElement };
    return {
      sameRoot: audit.privateModalNode === document.querySelector('[data-customer-private-modal]'),
      rootHidden: audit.privateModalNode?.hidden ?? true,
      rootInert: audit.privateModalNode?.hasAttribute('inert') ?? true,
      ariaHidden: audit.privateModalNode?.getAttribute('aria-hidden') ?? null,
      display: audit.privateModalNode ? getComputedStyle(audit.privateModalNode).display : null,
      bodyOverflow: document.body.style.overflow,
    };
  });
  expect(restoredModal).toEqual({
    sameRoot: true,
    rootHidden: false,
    rootInert: false,
    ariaHidden: null,
    display: 'flex',
    bodyOverflow: 'hidden',
  });
  await dialog.getByRole('button', 'إبقاء العنوان').tap();
});

test('a confirmed identity change replaces private content and logout clears the new identity', async ({ app, browser, screen }) => {
  let nextCheck: HeldCheck | null = null;
  await browser.route('**/api/customers/me', async (route) => {
    const heldCheck = nextCheck;
    if (heldCheck) {
      nextCheck = null;
      heldCheck.markSeen();
      await heldCheck.released;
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
  const { header, main } = await signInCustomer(app, screen);
  await main.getByRole('region', 'المعلومات الشخصية').getByRole('button', 'تعديل').tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await firstName.fill('Identity one private draft');
  await browser.evaluate(() => {
    const audit = window as typeof window & { oldIdentityField?: HTMLInputElement; oldIdentityWrapper?: HTMLElement };
    audit.oldIdentityField = document.querySelector<HTMLInputElement>('input[name="first_name"]') ?? undefined;
    audit.oldIdentityWrapper = document.querySelector<HTMLElement>('[data-customer-private-content]') ?? undefined;
  });

  const identityChange = createHeldCheck('identity-change');
  nextCheck = identityChange;
  await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
  await identityChange.seen;
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toBeVisible();
  const identityPending = await browser.evaluate(() => ({
    fieldConnected: (window as typeof window & { oldIdentityField?: HTMLInputElement }).oldIdentityField?.isConnected ?? false,
    wrapperHidden: (window as typeof window & { oldIdentityWrapper?: HTMLElement }).oldIdentityWrapper?.hidden ?? false,
  }));
  expect(identityPending).toEqual({ fieldConnected: true, wrapperHidden: true });
  identityChange.release();
  await expect(main.getByText('جارٍ التحقق من الجلسة...')).toHaveCount(0);

  await main.getByRole('region', 'المعلومات الشخصية').getByRole('button', 'تعديل').tap();
  const replacementField = main.getByLabel('الاسم الأول');
  await expect(replacementField).toHaveValue('Rama', { timeout: 10_000 });
  const replacedIdentity = await browser.evaluate(() => ({
    oldFieldConnected: (window as typeof window & { oldIdentityField?: HTMLInputElement }).oldIdentityField?.isConnected ?? false,
    oldWrapperConnected: (window as typeof window & { oldIdentityWrapper?: HTMLElement }).oldIdentityWrapper?.isConnected ?? false,
    replacementIsOld: document.querySelector('input[name="first_name"]') === (window as typeof window & { oldIdentityField?: HTMLInputElement }).oldIdentityField,
    replacementValue: document.querySelector<HTMLInputElement>('input[name="first_name"]')?.value ?? null,
  }));
  expect(replacedIdentity).toEqual({
    oldFieldConnected: false,
    oldWrapperConnected: false,
    replacementIsOld: false,
    replacementValue: 'Rama',
  });

  await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await header.getByRole('button', 'تسجيل الخروج').tap();
  await expect(header.getByRole('button', 'الدخول قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => document.querySelector('[data-customer-private-content]') === null)).toBe(true);
});
