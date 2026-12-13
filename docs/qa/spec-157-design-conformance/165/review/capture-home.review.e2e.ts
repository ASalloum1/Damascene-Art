// Scratch capture for #165 (spec #157): reference | app pairs of the manager homes.
//
// Run from frontend/store-manager-dashboard, with the R-HOME prototype (fd5a5ef1) and
// the R-TRS prototype (a4e996fd) served as in the register's "Running the references":
//
//   cp ../../docs/qa/spec-157-design-conformance/165/capture-home.e2e.ts tests/zz-165-capture.e2e.ts
//   REF_HOME=http://127.0.0.1:47311 REF_TRS=http://127.0.0.1:47312 CAPTURE_DIR=/abs/raw \
//   CAPTURE_ROLES=branch,online,admin \
//   E2E_DATABASE_PATH=/tmp/<fresh>.sqlite flock ~/.cache/damascene-art/e2e.lock timeout 45m \
//     npx e2e run tests/zz-165-capture.e2e.ts --retries 0 --exclude-tag live-model --output .e2e/runs/zz-165
//   rm tests/zz-165-capture.e2e.ts
//
// It signs in once per role through the real staff login, then drives its own Chromium
// (playwright-core) so it can take full-page shots at any viewport. Each shot is
// <role>-<cell>-<state>-{ref,app}.png in CAPTURE_DIR; compose.sh pairs them.
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';

const OUT = process.env.CAPTURE_DIR || '';
const REF_HOME = process.env.REF_HOME || 'http://127.0.0.1:47311';
const REF_TRS = process.env.REF_TRS || 'http://127.0.0.1:47312';
const ROLES = (process.env.CAPTURE_ROLES || 'branch,online,admin').split(',');
const CELLS = (process.env.CAPTURE_CELLS || 'AL-D,AD-D,EL-D,ED-D,AL-P,AD-P,EL-P,ED-P').split(',');

type Role = 'branch' | 'online' | 'admin';
const ACCOUNTS: Record<Role, { credential: string; home: string }> = {
  branch: { credential: 'manager', home: '/store/' },
  online: { credential: 'online', home: '/store/' },
  admin: { credential: 'admin', home: '/admin/' },
};

// Each state opens one popup from the home header; the label is the same on both sides.
const TASK = { name: 'task', expand: true };
const ONLY_STATES = process.env.CAPTURE_STATES ? process.env.CAPTURE_STATES.split(',') : null;
type State = { name: string; button?: RegExp; expand?: boolean; refFirst?: (page: Page) => Promise<void>; chip?: { ref: RegExp; app: RegExp } };
const STATES: Record<Role, State[]> = {
  branch: [
    { name: 'home' },
    TASK,
    { name: 'statement', button: /^(كشف خزينة الفرع|Branch Treasury Statement)$/ },
    { name: 'cashcount', button: /^(تسجيل العدّ الفعلي|Record Cash Count)$/ },
  ],
  online: [
    { name: 'home' },
    TASK,
    { name: 'statement', button: /^(فتح كشف الخزينة والعدّ الفعلي|Treasury & Cash Count)$/ },
    { name: 'receivables', button: /^(تسديد مستحقات الفروع|Settle Branch Receivables)$/ },
  ],
  admin: [
    { name: 'home' },
    TASK,
    { name: 'audit', button: /^(تدقيق حركة (موقع|متجر)|Audit a (Location|Store))$/ },
    { name: 'withdraw', button: /^(سحب نقد من (موقع|متجر)|Withdraw Cash from (Location|Store)|Withdraw from)/ },
    // A branch statement with the conditional «حركات الإدارة على الخزينة اليوم» section (R-TRS):
    // the prototype needs an admin movement first, so it withdraws from «فرع الميدان» in-page.
    {
      name: 'audit-branch',
      button: /^(تدقيق حركة (موقع|متجر)|Audit a (Location|Store))$/,
      refFirst: async (page) => {
        await page.getByRole('button', { name: /^(سحب نقد من متجر|Withdraw Cash from Store)$/ }).click();
        await page.locator('[data-testid="confirm-withdraw-btn"]').click();
        await page.waitForTimeout(600);
        if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      },
      chip: { ref: /^(فرع الميدان|Al-Midan)/, app: /Downtown/ },
    },
  ],
};

function cellSpec(cell: string) {
  const [code, size] = cell.split('-');
  return {
    lang: code[0] === 'A' ? 'ar' : 'en',
    theme: code[1] === 'L' ? 'light' : 'dark',
    viewport: size === 'D' ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    isMobile: size === 'P',
  } as const;
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}' });
  await page.waitForTimeout(400);
}

async function shoot(page: Page, file: string, popup: boolean) {
  await settle(page);
  if (popup) {
    // Reviewer change: unclip the open popup (same CSS on both sides) and shoot the dialog itself
    // at its natural height, so no part of a statement hides behind an inner scroll.
    const dialog = page.locator('[role="dialog"]').last();
    await dialog.evaluate((root) => {
      for (const el of [root, ...root.querySelectorAll('*')] as HTMLElement[]) {
        const st = getComputedStyle(el);
        if (/(auto|scroll|hidden)/.test(st.overflowY) || st.maxHeight !== 'none') {
          el.style.setProperty('max-height', 'none', 'important');
          el.style.setProperty('overflow', 'visible', 'important');
        }
        if (el === root) el.style.setProperty('height', 'auto', 'important');
      }
    });
    const vp0 = page.viewportSize()!;
    const box = await dialog.boundingBox();
    const need = Math.min(Math.ceil((box?.height || 0) + 120), 14000);
    if (need > vp0.height) { await page.setViewportSize({ width: vp0.width, height: need }); await page.waitForTimeout(300); }
    await dialog.screenshot({ path: file });
    await page.setViewportSize(vp0);
    return;
  }
  // The app and the popups scroll inside inner containers, which a full-page shot misses:
  // grow the viewport by the largest hidden scroll height (the popup's own when one is open).
  const extra = await page.evaluate((onlyDialog) => {
    const scope = onlyDialog ? document.querySelector('[role="dialog"]') : document.body;
    if (!scope) return 0;
    let most = document.documentElement.scrollHeight - window.innerHeight;
    for (const el of [scope, ...scope.querySelectorAll('*')] as HTMLElement[]) {
      const style = getComputedStyle(el);
      if (!/(auto|scroll)/.test(style.overflowY)) continue;
      most = Math.max(most, el.scrollHeight - el.clientHeight);
    }
    return Math.max(0, most);
  }, popup);
  const vp = page.viewportSize()!;
  // Popups are sized from the viewport height, so one step can still leave overflow: repeat.
  let height = vp.height;
  let more = extra;
  for (let round = 0; round < 6 && more > 0 && height < 12000; round += 1) {
    height = Math.min(height + more + 40, 12000);
    await page.setViewportSize({ width: vp.width, height });
    await page.waitForTimeout(250);
    more = await page.evaluate((onlyDialog) => {
      // Every scroll container counts: the first [role="dialog"] in the DOM is not always the popup.
      void onlyDialog;
      let most = document.documentElement.scrollHeight - window.innerHeight;
      for (const el of [document.body, ...document.body.querySelectorAll('*')] as HTMLElement[]) {
        if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
        most = Math.max(most, el.scrollHeight - el.clientHeight);
      }
      return Math.max(0, most);
    }, popup);
  }
  await page.waitForTimeout(150);
  await page.screenshot({ path: file });
  await page.setViewportSize(vp);
}

async function openState(page: Page, button: RegExp | undefined, expand = false) {
  if (expand) {
    // The first task row's inline expansion (same class name on both sides).
    const row = page.locator('button[class*="expandTrigger"][aria-expanded="false"]').first();
    if (!(await row.count())) return false;
    await row.click();
    return true;
  }
  if (!button) return true;
  const target = page.getByRole('button', { name: button }).first();
  if (!(await target.count())) return false;
  await target.scrollIntoViewIfNeeded();
  await target.click();
  await page.getByRole('dialog').first().waitFor({ state: 'visible', timeout: 10_000 });
  return true;
}

function refUrl(role: Role, cell: ReturnType<typeof cellSpec>, empty: boolean) {
  const params = new URLSearchParams({ lang: cell.lang, theme: cell.theme });
  if (empty) params.set('empty', '1');
  // The admin home is R-HOME layered by R-TRS: the R-TRS home carries the treasury layer.
  if (role === 'admin') return `${REF_TRS}/?prototype=treasury-withdrawal&role=admin&page=home&${params}`;
  return `${REF_HOME}/?prototype=manager-home&role=${role}&${params}`;
}


// Puts each home into a state with today's money movements, through the homes' own dialogs:
// admin deposit, store funding and a full withdrawal; online pays a branch; branch counts cash
// with a difference. Each step is logged to prepare.log; a failed step leaves the rest running.
const prepLog: string[] = [];
let stepPage: Page | null = null;
async function step(name: string, fn: () => Promise<void>) {
  try {
    // Reviewer change: start each step from a freshly loaded home, so a dialog never opens on
    // balances fetched before the previous step's save (seen once: funding showed 0.00 after a deposit).
    if (stepPage) {
      await stepPage.reload();
      await stepPage.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 });
      await settle(stepPage);
    }
    await fn();
    prepLog.push(`ok   ${name}`);
  } catch (error) {
    // Keep Playwright's call log (what the click waited for) and the screen at the failure.
    prepLog.push(`FAIL ${name}: ${String(error).split('\n').slice(0, 14).join('\n     ')}`);
    await stepPage?.screenshot({ path: `${OUT}/prepare-fail-${name.replace(/[^a-z0-9]+/gi, '-')}.png` }).catch(() => {});
  }
}

async function prepare(chrome: Browser, origin: string, storage: string, role: Role) {
  const ctx = await chrome.newContext({ viewport: { width: 1440, height: 900 }, storageState: JSON.parse(storage) });
  await ctx.addInitScript(() => localStorage.setItem('damascene.auth.staff.language.v1', 'ar'));
  const page = await ctx.newPage();
  stepPage = page;
  await page.goto(`${origin}${ACCOUNTS[role].home}`);
  await page.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 });
  await settle(page);
  const dialog = () => page.getByRole('dialog').last();
  const closed = () => page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  if (role === 'admin') {
    await step('admin deposit 2000', async () => {
      await page.getByRole('button', { name: 'إيداع مباشر' }).click();
      await dialog().getByLabel('المبلغ', { exact: true }).fill('2000');
      await dialog().getByLabel(/ملاحظة الإيداع/).fill('#165 capture opening cash');
      await dialog().getByRole('button', { name: 'تأكيد الإيداع' }).click();
      await closed();
    });
    await step('admin funds Downtown 300', async () => {
      await page.getByRole('button', { name: 'تغذية متجر' }).first().click();
      const select = dialog().getByRole('combobox').first();
      const value = await select.locator('option', { hasText: 'Damascene Art Downtown' }).getAttribute('value');
      await select.selectOption(value!);
      await dialog().getByLabel('المبلغ', { exact: true }).fill('300');
      await dialog().getByRole('button', { name: 'تأكيد التغذية' }).click();
      await closed();
    });
    await step('admin spends 150', async () => {
      await page.getByRole('button', { name: 'صرف' }).first().click();
      await dialog().getByLabel('المبلغ', { exact: true }).fill('150');
      const note = dialog().locator('textarea').first();
      if (await note.count()) await note.fill('#165 capture spending');
      await dialog().getByRole('button', { name: /^تأكيد/ }).click();
      await closed();
    });
    await step('admin withdraws the online store in full', async () => {
      await page.getByRole('button', { name: /^سحب نقد من متجر$/ }).click();
      const select = dialog().getByRole('combobox').first();
      const value = await select.locator('option', { hasText: /الإلكتروني|Online/ }).first().getAttribute('value');
      await select.selectOption(value!);
      await dialog().getByRole('button', { name: 'أقر باستلام المبلغ المعروض' }).click();
      await closed();
    });
  }
  if (role === 'online') {
    await step('online pays Downtown 100', async () => {
      await page.getByRole('button', { name: 'تسديد مستحقات الفروع' }).first().click();
      const select = page.locator('#settle-branch-select');
      const value = await select.locator('option', { hasText: 'Downtown' }).first().getAttribute('value');
      await select.selectOption(value!);
      await page.locator('#settle-amount-input').fill('100');
      await dialog().getByRole('button', { name: /تأكيد الدفع/ }).click();
      await page.waitForTimeout(1500);
      await page.keyboard.press('Escape');
    });
  }
  if (role === 'branch') {
    await step('branch counts cash with a 10 shortfall', async () => {
      await page.getByRole('button', { name: 'تسجيل العدّ الفعلي' }).first().click();
      const input = dialog().locator('input[data-testid^="cash-count-input-"]');
      const expected = Number((await dialog().locator('[data-testid="popup-cash-count-status"], strong').allTextContents())
        .map((text) => text.match(/([\d,]+(?:\.\d+)?)\s*\$/)?.[1]).find(Boolean)?.replace(/,/g, '') || '0');
      await input.fill(String(expected >= 10 ? expected - 10 : expected + 40));
      await dialog().locator('[data-testid^="cash-count-submit-"]').click();
      await page.waitForTimeout(1500);
      await page.keyboard.press('Escape');
    });
  }
  await ctx.close();
}

// #164 cross-check after every role's steps: the home's card and «نقد المتاجر» against
// «إدارة الخزائن» and the API, on the same database.
async function crossCheck(chrome: Browser, origin: string, storage: string) {
  const ctx = await chrome.newContext({ viewport: { width: 1440, height: 900 }, storageState: JSON.parse(storage) });
  await ctx.addInitScript(() => localStorage.setItem('damascene.auth.staff.language.v1', 'ar'));
  const page = await ctx.newPage();
  stepPage = page;
  await page.goto(`${origin}/admin/`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 });
  // #164 cross-check: the home card and «إدارة الخزائن» read the same management treasury.
  await step('admin cross-check home card against the treasury page', async () => {
    await page.reload();
    await page.locator('[data-testid="management-treasury-rail-card"]').waitFor();
    await settle(page);
    const card = {
      balance: await page.getByTestId('mgmt-treasury-balance').textContent(),
      openingPlusIn: await page.getByTestId('mgmt-treasury-opening-in').textContent(),
      out: await page.getByTestId('mgmt-treasury-out').textContent(),
      storesCash: await page.getByTestId('rail-calculated-treasury').textContent(),
    };
    const api = await page.evaluate(async () => (await (await fetch('/api/admin/treasury/management', { headers: { accept: 'application/json' } })).json()).data);
    await page.goto(`${origin}/admin/treasury-management`);
    await page.getByRole('heading', { name: 'إدارة الخزائن', level: 1 }).waitFor({ timeout: 20_000 });
    await settle(page);
    await page.screenshot({ path: `${OUT}/admin-AL-D-treasury-page-app.png` });
    const pageText = (await page.locator('main').textContent()) || '';
    const storesCashOnPage = pageText.match(/نقد المتاجر \(\d+\)\s*(-?[\d,.]+ \$)/)?.[1] || null;
    writeFileSync(`${OUT}/admin-crosscheck.json`, JSON.stringify({
      card,
      storesCashOnPage,
      management: api?.management,
      sites: (api?.sites || []).map((site: any) => ({ store: site.store?.name, balance: site.balance })),
    }, null, 2));
  });
  await ctx.close();
}

async function captureRole(chrome: Browser, origin: string, storage: string, role: Role) {
  if (process.env.CAPTURE_STATES_ONLY) return captureStates(chrome, origin, storage, role);
  for (const cellName of CELLS) {
    const cell = cellSpec(cellName);
    for (const state of STATES[role]) {
      if (ONLY_STATES && !ONLY_STATES.includes(state.name)) continue;
      const base = `${OUT}/${role}-${cellName}-${state.name}`;
      // Reference side.
      const refCtx = await chrome.newContext({ viewport: cell.viewport, isMobile: cell.isMobile, hasTouch: cell.isMobile, colorScheme: cell.theme });
      const ref = await refCtx.newPage();
      await ref.goto(refUrl(role, cell, false));
      await settle(ref);
      if (state.refFirst) await state.refFirst(ref).catch(() => {});
      if (await openState(ref, state.button, state.expand)) {
        if (state.chip) await ref.getByRole('dialog').getByRole('button', { name: state.chip.ref }).first().click().catch(() => {});
        await shoot(ref, `${base}-ref.png`, Boolean(state.button));
      }
      await refCtx.close();

      // App side, same language and theme through the staff preferences.
      const appCtx = await chrome.newContext({ viewport: cell.viewport, isMobile: cell.isMobile, hasTouch: cell.isMobile, colorScheme: cell.theme, storageState: JSON.parse(storage) });
      await appCtx.addInitScript(([lang, theme]) => {
        localStorage.setItem('damascene.auth.staff.language.v1', lang);
        localStorage.setItem('damascene.auth.staff.theme.v1', theme);
      }, [cell.lang, cell.theme]);
      const app = await appCtx.newPage();
      await app.goto(`${origin}${ACCOUNTS[role].home}`);
      await app.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 });
      await settle(app);
      if (await openState(app, state.button, state.expand)) {
        if (state.chip) await app.getByRole('dialog').getByRole('button', { name: state.chip.app }).first().click().catch(() => {});
        await shoot(app, `${base}-app.png`, Boolean(state.button));
      }
      await appCtx.close();
    }
  }
  if (!ONLY_STATES) await captureStates(chrome, origin, storage, role);
}

// Empty state from the prototype's own toggle; empty, error and loading on the app side.
async function captureStates(chrome: Browser, origin: string, storage: string, role: Role) {
  const cell = cellSpec('AL-D');
  const ctx = await chrome.newContext({ viewport: cell.viewport, colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.goto(refUrl(role, cell, true));
  await shoot(page, `${OUT}/${role}-AL-D-empty-ref.png`, false);
  await ctx.close();

  // App-side empty, error and loading: the dashboard response is altered in this capture
  // browser only (the prototype has no error or loading state to compare with).
  const variants: Array<[string, (route: any) => Promise<void>]> = [
    ['empty', async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      const clear = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (node.workbench && Array.isArray(node.workbench.tasks)) node.workbench.tasks = [];
        Object.values(node).forEach(clear);
      };
      clear(body);
      await route.fulfill({ response: res, json: body });
    }],
    ['error', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } })],
    ['loading', () => new Promise(() => {})],
  ];
  for (const [name, handler] of variants) {
    const appCtx = await chrome.newContext({ viewport: cell.viewport, colorScheme: 'light', storageState: JSON.parse(storage) });
    await appCtx.addInitScript(() => {
      localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
      localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
    });
    const appPage = await appCtx.newPage();
    await appPage.route(/\/api\/.*dashboard(\?|$)/, handler);
    await appPage.goto(`${origin}${ACCOUNTS[role].home}`);
    await appPage.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 }).catch(() => {});
    await appPage.waitForTimeout(name === 'loading' ? 1500 : 800);
    await appPage.screenshot({ path: `${OUT}/${role}-AL-D-${name}-app.png` });
    await appCtx.close();
  }
}

test('capture #165 home pairs', { timeout: 1_800_000 }, async ({ app, browser, screen }) => {
  expect(OUT, 'set CAPTURE_DIR').not.toBe('');
  mkdirSync(OUT, { recursive: true });
  await app.open('/staff/login');
  const origin = await browser.evaluate(() => location.origin);
  const chrome = await chromium.launch();
  const sessions = new Map<Role, string>();
  try {
    for (const role of ROLES as Role[]) {
      // Sign in through the e2e browser (the password stays a Secret), then hand its
      // session cookies to the capture browser.
      const account = credentials.user(ACCOUNTS[role].credential);
      await browser.clearCookies();
      await browser.goto(role === 'admin' ? `${origin}/admin/` : `${origin}/staff/login`);
      await screen.getByLabel('البريد الإلكتروني').fill(account.username);
      await screen.getByLabel('كلمة المرور').fill(account.password);
      await screen.getByRole('button', 'تسجيل الدخول').tap();
      await expect(screen.getByTestId('daily-workbench')).toBeVisible({ timeout: 30_000 });
      const storage = JSON.stringify({ cookies: await browser.cookies(), origins: [] });
      sessions.set(role, storage);
    }
    if (!process.env.CAPTURE_SKIP_PREPARE) {
      for (const role of ['admin', 'online', 'branch'] as Role[]) if (sessions.has(role)) await prepare(chrome, origin, sessions.get(role)!, role);
      if (sessions.has('admin')) await crossCheck(chrome, origin, sessions.get('admin')!);
      writeFileSync(`${OUT}/prepare.log`, prepLog.join('\n') + '\n');
      // Captures from a half-prepared day are not the state the pairs claim: stop here.
      expect(prepLog.filter((line) => line.startsWith('FAIL')), 'every preparation step succeeds (see prepare.log)').toEqual([]);
    }
    for (const role of ROLES as Role[]) await captureRole(chrome, origin, sessions.get(role)!, role);
  } finally {
    await chrome.close();
  }
});
