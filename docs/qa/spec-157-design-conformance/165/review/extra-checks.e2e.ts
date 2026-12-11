// #165 reviewer's supplementary capture (spec #157). Scratch: copy to tests/zz-165r-extra.e2e.ts,
// run with REF_HOME, REF_TRS, CAPTURE_DIR, a fresh E2E_DATABASE_PATH, behind the shared lock.
// Records, for each role and each side (reference | app): an ordered outline (headings, buttons,
// tabs) in AR and EN, header hover, task filter chips, the cash-movements section (default state,
// order), popup closing (Escape, ×, outside click) and focus trap, a task action round trip,
// horizontal overflow at 390 and Arabic-Indic digits.
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';

const OUT = process.env.CAPTURE_DIR || '';
const REF_HOME = process.env.REF_HOME || '';
const REF_TRS = process.env.REF_TRS || '';
type Role = 'branch' | 'online' | 'admin';
const ROLES: Role[] = ['branch', 'online', 'admin'];
const ACCOUNTS: Record<Role, { credential: string; home: string }> = {
  branch: { credential: 'manager', home: '/store/' },
  online: { credential: 'online', home: '/store/' },
  admin: { credential: 'admin', home: '/admin/' },
};
const POPUPS: Record<Role, Array<[string, RegExp]>> = {
  branch: [
    ['statement', /^(كشف خزينة الفرع|Branch Treasury Statement)$/],
    ['cashcount', /^(تسجيل العدّ الفعلي|Record Cash Count)$/],
  ],
  online: [
    ['statement', /^(فتح كشف الخزينة والعدّ الفعلي|Treasury & Cash Count)$/],
    ['receivables', /^(تسديد مستحقات الفروع|Settle Branch Receivables)$/],
  ],
  admin: [
    ['audit', /^(تدقيق حركة (موقع|متجر)|Audit a (Location|Store))$/],
    ['withdraw', /^(سحب نقد من (موقع|متجر)|Withdraw Cash from (Location|Store))$/],
  ],
};
const CELLS = ['AL-D', 'AD-D', 'EL-D', 'ED-D', 'AL-P', 'AD-P', 'EL-P', 'ED-P'];
const result: Record<string, any> = {};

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
  await page.waitForTimeout(500);
}

async function openSide(chrome: Browser, side: 'ref' | 'app', role: Role, cellName: string, origin: string, storage: string) {
  const cell = cellSpec(cellName);
  const ctx = await chrome.newContext({
    viewport: cell.viewport, isMobile: cell.isMobile, hasTouch: cell.isMobile, colorScheme: cell.theme,
    ...(side === 'app' ? { storageState: JSON.parse(storage) } : {}),
  });
  if (side === 'app') {
    await ctx.addInitScript(([lang, theme]) => {
      localStorage.setItem('damascene.auth.staff.language.v1', lang);
      localStorage.setItem('damascene.auth.staff.theme.v1', theme);
    }, [cell.lang, cell.theme]);
  }
  const page = await ctx.newPage();
  if (side === 'ref') {
    const q = `lang=${cell.lang}&theme=${cell.theme}`;
    await page.goto(role === 'admin'
      ? `${REF_TRS}/?prototype=treasury-withdrawal&role=admin&page=home&${q}`
      : `${REF_HOME}/?prototype=manager-home&role=${role}&${q}`);
  } else {
    await page.goto(`${origin}${ACCOUNTS[role].home}`);
    await page.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 });
  }
  await settle(page);
  return { ctx, page };
}

// Ordered outline of the page body outside the shell (sidebar, top bar, prototype tool bars).
async function outline(page: Page, scope = 'body') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const skip = (el: Element) => Boolean(el.closest('aside, nav, [class*="sidebar"], [class*="topbar"], [class*="previewTools"], [class*="floatTool"], [class*="utilityBar"]'));
    const out: string[] = [];
    root.querySelectorAll('h1,h2,h3,h4,h5,[role="tab"],button,a[href],summary,th,[role="columnheader"]').forEach((el) => {
      if (skip(el)) return;
      const box = (el as HTMLElement).getBoundingClientRect();
      if (!box.width || !box.height) return;
      const text = ((el as HTMLElement).innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 90);
      if (!text) return;
      out.push(`${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}: ${text}`);
    });
    return out;
  }, scope);
}

async function popupBehaviour(page: Page, button: RegExp) {
  const res: Record<string, any> = {};
  const opener = page.getByRole('button', { name: button }).first();
  if (!(await opener.count())) return { missing: true };
  const dialogs = page.locator('[role="dialog"]');
  const open = async () => {
    await opener.scrollIntoViewIfNeeded();
    await opener.click();
    await dialogs.last().waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(300);
  };
  const isOpen = async () => (await dialogs.count()) > 0 && (await dialogs.last().isVisible().catch(() => false));
  await open();
  const geo = await page.evaluate(() => {
    const d = [...document.querySelectorAll('[role="dialog"]')].pop() as HTMLElement;
    const r = d.getBoundingClientRect();
    return { modal: d.getAttribute('aria-modal'), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight };
  });
  res.geometry = geo;
  res.focusInsideOnOpen = await page.evaluate(() => ([...document.querySelectorAll('[role="dialog"]')].pop() as HTMLElement).contains(document.activeElement));
  let escaped = 0;
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => ([...document.querySelectorAll('[role="dialog"]')].pop() as HTMLElement).contains(document.activeElement)))) escaped += 1;
  }
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Shift+Tab');
    if (!(await page.evaluate(() => ([...document.querySelectorAll('[role="dialog"]')].pop() as HTMLElement).contains(document.activeElement)))) escaped += 1;
  }
  res.tabEscapes = escaped;
  res.outline = await outline(page, '[role="dialog"]:last-of-type');
  res.digitsArabicIndic = /[٠-٩]/.test(await dialogs.last().innerText());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  res.escapeCloses = !(await isOpen());
  res.focusReturnsToOpener = await opener.evaluate((el) => el === document.activeElement).catch(() => false);
  if (await isOpen()) await page.keyboard.press('Escape');
  await open();
  const close = dialogs.last().getByRole('button', { name: /^(×|إغلاق.*|Close.*|close)$/i }).first();
  res.closeButtonLabel = (await close.count()) ? (await close.getAttribute('aria-label')) || (await close.innerText()) : null;
  if (await close.count()) { await close.click(); await page.waitForTimeout(400); }
  res.closeButtonCloses = !(await isOpen());
  if (await isOpen()) await page.keyboard.press('Escape');
  await open();
  await page.mouse.click(geo.vw - 4, geo.vh - 4);
  await page.waitForTimeout(400);
  res.outsideClickCloses = !(await isOpen());
  if (await isOpen()) await page.keyboard.press('Escape');
  return res;
}

async function reviewRole(chrome: Browser, role: Role, origin: string, storage: string) {
  for (const side of ['ref', 'app'] as const) {
    const key = `${role}-${side}`;
    const r: Record<string, any> = { cells: {} };
    // Per cell: overflow, digits, outline (desktop only, AR and EN).
    for (const cellName of CELLS) {
      const { ctx, page } = await openSide(chrome, side, role, cellName, origin, storage);
      const c: Record<string, any> = {};
      c.hOverflow = await page.evaluate(() => {
        const doc = document.documentElement;
        const wide = [...document.querySelectorAll('body *')].filter((el) => {
          const b = (el as HTMLElement).getBoundingClientRect();
          return b.width > 0 && (b.right > innerWidth + 1 || b.left < -1) && getComputedStyle(el).position !== 'fixed'
            && !(el as HTMLElement).closest('[class*="sidebar"],aside,nav,[class*="tableWrap"],[class*="scroll"],table');
        }).slice(0, 5).map((el) => `${el.tagName}.${String((el as HTMLElement).className).slice(0, 40)}`);
        return { docScroll: doc.scrollWidth > doc.clientWidth, offenders: wide };
      });
      c.arabicIndic = /[٠-٩]/.test(await page.evaluate(() => document.body.innerText));
      c.dir = await page.evaluate(() => document.documentElement.dir || document.body.dir || getComputedStyle(document.body).direction);
      if (cellName === 'AL-D' || cellName === 'ED-D') c.outline = await outline(page);
      r.cells[cellName] = c;
      await ctx.close();
    }
    // Interaction checks in AL-D.
    const { ctx, page } = await openSide(chrome, side, role, 'AL-D', origin, storage);
    const header = page.locator('[class*="pageHeader"]').first();
    if (await header.count()) {
      await header.screenshot({ path: `${OUT}/${role}-AL-D-header-${side}.png` });
      const glyph = page.locator('[class*="headerGlyph"]').first();
      const title = header.locator('h1, h2').first();
      const before = await title.evaluate((el) => getComputedStyle(el, '::after').width).catch(() => null);
      if (await glyph.count()) await glyph.hover(); else await title.hover();
      await page.waitForTimeout(600);
      const after = await title.evaluate((el) => getComputedStyle(el, '::after').width).catch(() => null);
      await header.screenshot({ path: `${OUT}/${role}-AL-D-header-hover-${side}.png` });
      r.header = {
        goldBarBefore: before, goldBarAfterHover: after,
        style: await header.evaluate((el) => { const s = getComputedStyle(el); return { bg: s.backgroundColor, radius: s.borderRadius, borderTop: s.borderTopWidth + ' ' + s.borderTopColor }; }),
        reducedMotionRule: await page.evaluate(() => [...document.styleSheets].some((sheet) => { try { return [...sheet.cssRules].some((rule) => rule.cssText.includes('prefers-reduced-motion')); } catch { return false; } })),
      };
    }
    // Task sections and filter chips.
    r.taskSections = await page.locator('[class*="taskSectionLabel"]').allInnerTexts();
    r.taskTitles = await page.locator('[class*="taskTitle"]').allInnerTexts();
    const chips = page.locator('[class*="filterChips"]').first().locator('button');
    r.chips = await chips.allInnerTexts();
    r.chipCounts = [];
    const chipTotal = await chips.count();
    for (let i = 0; i < chipTotal; i += 1) {
      await chips.nth(i).click();
      await page.waitForTimeout(250);
      r.chipCounts.push({ chip: (await chips.nth(i).innerText()).replace(/\s+/g, ' '), pressed: await chips.nth(i).getAttribute('aria-pressed'), visibleTasks: await page.locator('[class*="taskTitle"]').count() });
      if (i === 1) await page.locator('[class*="filterChips"]').first().locator('xpath=ancestor::section[1]').screenshot({ path: `${OUT}/${role}-AL-D-filter-${side}.png` }).catch(() => {});
    }
    if (chipTotal) await chips.first().click();
    // Cash movements: default collapsed, then oldest first.
    // The section lives in the statement / audit popup.
    const stmtOpener = page.getByRole('button', { name: POPUPS[role][0][1] }).first();
    if (await stmtOpener.count()) { await stmtOpener.click(); await page.locator('[role="dialog"]').last().waitFor({ timeout: 10_000 }).catch(() => {}); await page.waitForTimeout(400); }
    const toggle = page.locator('[role="dialog"] [data-testid="cash-movements-toggle"]').first();
    if (await toggle.count()) {
      r.movementsDefaultExpanded = await toggle.getAttribute('aria-expanded');
      r.movementsToggleText = (await toggle.innerText()).replace(/\s+/g, ' ');
      await toggle.scrollIntoViewIfNeeded();
      await toggle.click();
      await page.waitForTimeout(400);
      const section = page.locator('[role="dialog"] [class*="movementsSection"]').first();
      await section.scrollIntoViewIfNeeded().catch(() => {});
      r.movementItems = (await page.locator('[data-testid="cash-movements-list"] [class*="movementItem"]').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
      await section.screenshot({ path: `${OUT}/${role}-AL-D-movements-${side}.png` }).catch(() => {});
    } else r.movementsToggle = 'missing';
    if (await page.locator('[role="dialog"]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    // Task action round trip: expand the first task, click its first action, then come back.
    const row = page.locator('button[class*="expandTrigger"][aria-expanded="false"]').first();
    if (await row.count()) {
      await row.click();
      await page.waitForTimeout(400);
      r.firstTaskActions = await page.locator('[class*="inlineActionPane"] button, [class*="inlineActionPane"] a[href]').allInnerTexts();
      const action = page.locator('[class*="inlineActionPane"] button, [class*="inlineActionPane"] a[href]').first();
      if (await action.count()) {
        const startUrl = page.url();
        const label = (await action.innerText()).replace(/\s+/g, ' ');
        await action.click();
        await page.waitForTimeout(1200);
        const opened = (await page.locator('[role="dialog"]').count()) > 0;
        r.taskRoundTrip = { label, navigatedTo: page.url() !== startUrl ? new URL(page.url()).pathname + new URL(page.url()).search : null, openedDialog: opened };
        await page.screenshot({ path: `${OUT}/${role}-AL-D-taskaction-${side}.png` });
        if (opened) await page.keyboard.press('Escape');
        else if (page.url() !== startUrl) await page.goBack();
        await page.waitForTimeout(1200);
        r.taskRoundTrip.backOnHome = side === 'app' ? await page.locator('[data-testid="daily-workbench"]').isVisible().catch(() => false) : page.url() === startUrl;
      }
    }
    // Popups.
    r.popups = {};
    for (const [name, button] of POPUPS[role]) {
      await page.goto(page.url());
      await settle(page);
      r.popups[name] = await popupBehaviour(page, button).catch((error) => ({ error: String(error).slice(0, 200) }));
    }
    await ctx.close();
    result[key] = r;
  }
}

async function appPrepare(chrome: Browser, origin: string, sessions: Map<Role, string>) {
  const log: string[] = [];
  const run = async (role: Role, name: string, fn: (page: Page) => Promise<void>) => {
    const ctx = await chrome.newContext({ viewport: { width: 1440, height: 900 }, storageState: JSON.parse(sessions.get(role)!) });
    await ctx.addInitScript(() => localStorage.setItem('damascene.auth.staff.language.v1', 'ar'));
    const page = await ctx.newPage();
    await page.goto(`${origin}${ACCOUNTS[role].home}`);
    await page.locator('[data-testid="daily-workbench"]').waitFor({ timeout: 20_000 });
    await settle(page);
    try { await fn(page); log.push(`ok   ${role}: ${name}`); } catch (error) { log.push(`FAIL ${role}: ${name}: ${String(error).split('\n')[0]}`); await page.screenshot({ path: `${OUT}/prep-fail-${role}.png` }); }
    await ctx.close();
  };
  const dialog = (page: Page) => page.getByRole('dialog').last();
  const closed = (page: Page) => page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await run('admin', 'deposit 3000', async (page) => {
    await page.getByRole('button', { name: 'إيداع مباشر' }).click();
    await dialog(page).getByLabel('المبلغ', { exact: true }).fill('3000');
    await dialog(page).getByLabel(/ملاحظة الإيداع/).fill('#165 review opening cash');
    await dialog(page).getByRole('button', { name: 'تأكيد الإيداع' }).click();
    await closed(page);
  });
  for (const amount of ['60', '40']) {
    await run('online', `pays Downtown ${amount}`, async (page) => {
      await page.getByRole('button', { name: 'تسديد مستحقات الفروع' }).first().click();
      const select = page.locator('#settle-branch-select');
      await select.selectOption((await select.locator('option', { hasText: 'Downtown' }).first().getAttribute('value'))!);
      await page.locator('#settle-amount-input').fill(amount);
      await dialog(page).getByRole('button', { name: /تأكيد الدفع/ }).click();
      await page.waitForTimeout(1500);
    });
  }
  // Branch: count with a shortfall, recording the status before and after (save → refresh).
  await run('branch', 'count cash with a 10 shortfall', async (page) => {
    const status = page.getByText(/حالة آخر عدّ فعلي/).first().locator('xpath=..');
    result.branchStatusBeforeCount = (await status.innerText().catch(() => '')).replace(/\s+/g, ' ');
    await page.getByRole('button', { name: 'تسجيل العدّ الفعلي' }).first().click();
    const input = dialog(page).locator('input[data-testid^="cash-count-input-"]');
    const expected = Number((await dialog(page).locator('[data-testid="popup-cash-count-status"], strong').allTextContents())
      .map((text) => text.match(/([\d,]+(?:\.\d+)?)\s*\$/)?.[1]).find(Boolean)?.replace(/,/g, '') || '0');
    await input.fill(String(expected >= 10 ? expected - 10 : expected + 40));
    await dialog(page).locator('[data-testid^="cash-count-submit-"]').click();
    await page.waitForTimeout(1500);
    result.branchPopupStatusAfterSave = (await dialog(page).locator('[data-testid="popup-cash-count-status"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    result.branchStatusAfterCount = (await status.innerText().catch(() => '')).replace(/\s+/g, ' ');
  });
  // A movement after the count: the branch status must turn «تغيّر الرصيد».
  await run('admin', 'funds Downtown 300 after the count', async (page) => {
    await page.getByRole('button', { name: 'تغذية متجر' }).first().click();
    const select = dialog(page).getByRole('combobox').first();
    await select.selectOption((await select.locator('option', { hasText: 'Damascene Art Downtown' }).getAttribute('value'))!);
    await dialog(page).getByLabel('المبلغ', { exact: true }).fill('300');
    await dialog(page).getByRole('button', { name: 'تأكيد التغذية' }).click();
    await closed(page);
  });
  await run('branch', 'status after a later movement', async (page) => {
    result.branchStatusAfterLaterMovement = (await page.getByText(/حالة آخر عدّ فعلي/).first().locator('xpath=..').innerText().catch(() => '')).replace(/\s+/g, ' ');
    await page.screenshot({ path: `${OUT}/branch-AL-D-stale-app.png`, fullPage: true });
  });
  result.prepare = log;
}

test('#165 reviewer supplementary checks', { timeout: 2_400_000 }, async ({ app, browser, screen }) => {
  expect(OUT, 'set CAPTURE_DIR').not.toBe('');
  mkdirSync(OUT, { recursive: true });
  await app.open('/staff/login');
  const origin = await browser.evaluate(() => location.origin);
  const chrome = await chromium.launch();
  const sessions = new Map<Role, string>();
  try {
    for (const role of ROLES) {
      const account = credentials.user(ACCOUNTS[role].credential);
      await browser.clearCookies();
      await browser.goto(role === 'admin' ? `${origin}/admin/` : `${origin}/staff/login`);
      await screen.getByLabel('البريد الإلكتروني').fill(account.username);
      await screen.getByLabel('كلمة المرور').fill(account.password);
      await screen.getByRole('button', 'تسجيل الدخول').tap();
      await expect(screen.getByTestId('daily-workbench')).toBeVisible({ timeout: 30_000 });
      sessions.set(role, JSON.stringify({ cookies: await browser.cookies(), origins: [] }));
    }
    await appPrepare(chrome, origin, sessions);
    for (const role of ROLES) {
      await reviewRole(chrome, role, origin, sessions.get(role)!);
      writeFileSync(`${OUT}/extra.json`, JSON.stringify(result, null, 2));
    }
  } finally {
    writeFileSync(`${OUT}/extra.json`, JSON.stringify(result, null, 2));
    await chrome.close();
  }
});
