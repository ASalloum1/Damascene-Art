// #162 design comparison, store dashboard side (branch and online manager).
// Copy to frontend/store-manager-dashboard/tests/zz-162-capture.e2e.ts and run with
// PROTO_URL (R-RS 24c50983 served by Vite) and CAPTURE_DIR (absolute) set; see ../../162.md.
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { copyFileSync, mkdirSync } from 'node:fs';

const PROTO = process.env.PROTO_URL ?? '';
const OUT = process.env.CAPTURE_DIR ?? '';
const ONLY = (process.env.CAPTURE_CELLS ?? 'AL-D,AD-D,EL-D,ED-D,AL-P,AD-P,EL-P,ED-P').split(',');

type Cell = { id: string; lang: 'ar' | 'en'; theme: 'light' | 'dark'; width: number; height: number };
const CELLS: Cell[] = (['ar', 'en'] as const).flatMap((lang) => (['light', 'dark'] as const).flatMap((theme) =>
  ([[1440, 900, 'D'], [390, 844, 'P']] as const).map(([width, height, v]) => ({
    id: `${lang === 'ar' ? 'A' : 'E'}${theme === 'light' ? 'L' : 'D'}-${v}`, lang, theme, width, height,
  })))).filter((cell) => ONLY.includes(cell.id));

const ROLE = { branch: 'مدير الفرع', online: 'مدير الأونلاين', stores: 'مدير المتاجر' } as const;

async function save(app: any, name: string) {
  mkdirSync(OUT, { recursive: true });
  copyFileSync(await app.screenshot(name), `${OUT}/${name}.png`);
}

async function settle(browser: any) {
  await browser.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => setTimeout(() => resolve(true), 600))));
  await browser.evaluate(() => { window.scrollTo(0, 0); return true; });
}

async function openPrototype(app: any, browser: any, screen: any, role: keyof typeof ROLE, tab: RegExp, cell: Cell) {
  await browser.setViewport({ width: cell.width, height: cell.height });
  await app.open(`${PROTO}/?prototype=product-management`);
  await screen.getByLabel('الدور الحالي').selectOption({ label: ROLE[role] });
  if (cell.lang === 'en') await screen.getByRole('button', 'التبديل إلى الإنكليزية').tap();
  if (cell.theme === 'dark') await screen.getByRole('button', /تبديل المظهر|Toggle light\/dark theme/).tap();
  await screen.getByRole('navigation', /أقسام إدارة المنتجات|Products workspace tabs/).getByRole('button', tab).tap();
  await settle(browser);
}

async function openApp(app: any, browser: any, path: string, cell: Cell) {
  await browser.setViewport({ width: cell.width, height: cell.height });
  await app.open('/store/');
  await browser.evaluate(([language, theme]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', language);
    localStorage.setItem('damascene.auth.staff.theme.v1', theme);
    return true;
  }, [cell.lang, cell.theme]);
  await app.open(path);
  await settle(browser);
}


// Real transfers for the status cards: A (2 pcs, shipped, then 1 received by the online store: shortage)
// and B (1 pc, awaiting the sender). The seeded tray has 3 pcs at the branch.
async function seedTransfers(app: any, browser: any, screen: any, role: 'branch' | 'online') {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  if (role === 'branch') {
    for (const qty of ['2', '1']) {
      await main.getByRole('button', 'نقل بضاعة').tap();
      const dialog = screen.getByRole('dialog', 'نقل بضاعة');
      await dialog.getByLabel('ابحث عن الصنف بالاسم أو الرقم').fill('Stock Transfer Test Tray');
      await dialog.getByRole('option', /Stock Transfer Test Tray/).tap();
      await dialog.getByLabel('إلى موقع').selectOption({ label: 'المتجر الإلكتروني' });
      await dialog.getByLabel('الكمية').fill(qty);
      await dialog.getByRole('button', 'إنشاء تحويل').tap();
      await expect(screen.getByRole('dialog')).toHaveCount(0);
    }
    await main.getByRole('button', 'تأكيد إرسال 2 قطعة').tap();
    await expect(main.getByRole('status')).toBeVisible();
  } else {
    const shipped = main.getByRole('article').filter({ hasText: 'بالطريق' }).first();
    await shipped.getByLabel(/الكمية المستلمة الآن/).fill('1');
    await shipped.getByRole('button', 'تأكيد استلام الكمية').tap();
    await expect(main.getByRole('status')).toBeVisible();
  }
}

const INVENTORY_TAB = /^(المخزون|Inventory)$/;
const TRANSFERS_TAB = /^(التحويلات|Transfers)$/;
const ADD = /^(إضافة للطلب|Add to Request)$/;
const REVIEW = /مراجعة وإرسال طلب التعبئة|Review & Send Restock/;
const TRANSFER = /^(نقل بضاعة|Transfer Stock)$/;

// Criteria-named states, in AL-D and one dark phone cell by default (CAPTURE_EXTRA).
const EXTRA = (process.env.CAPTURE_EXTRA ?? 'AL-D,ED-P').split(',');
const SEARCH = /بحث في أرصدة الأصناف|Search stock items/;
const SEND = /^(إرسال إلى مدير المتاجر|Send to Stores Manager)$/;

async function captureStates(app: any, browser: any, screen: any, role: 'branch' | 'online', cell: Cell, tag: string) {
  for (const side of ['ref', 'app'] as const) {
    const open = async () => {
      if (side === 'ref') await openPrototype(app, browser, screen, role, INVENTORY_TAB, cell);
      else {
        await openApp(app, browser, '/store/?page=products&tab=inventory', cell);
        await expect(screen.getByRole('button', ADD).first()).toBeVisible({ timeout: 15_000 });
      }
    };
    // B162-01/02: instant search with its single ×, then no match.
    await open();
    await screen.getByLabel(SEARCH).fill(side === 'ref' ? 'DA-5' : 'DA-00');
    await settle(browser);
    await save(app, `${side}-search-${tag}`);
    await screen.getByLabel(SEARCH).fill('zzzz');
    await settle(browser);
    await save(app, `${side}-search-empty-${tag}`);
    // B162-05: a quantity of 0 is refused with role="alert"; a blank quantity sends, then «فتح «طلباتي»».
    await open();
    await screen.getByRole('button', ADD).first().tap();
    await screen.getByRole('button', ADD).first().tap();
    await screen.getByRole('button', REVIEW).tap();
    await browser.locator('[role="dialog"] input').first().fill('0');
    await screen.getByRole('button', SEND).tap();
    await expect(screen.getByRole('dialog').getByRole('alert')).toBeVisible();
    await settle(browser);
    await save(app, `${side}-restock-error-${tag}`);
    await browser.locator('[role="dialog"] input').first().fill('');
    await screen.getByRole('button', SEND).tap();
    await expect(screen.getByRole('button', /فتح «طلباتي»|Open My Requests/)).toBeVisible({ timeout: 15_000 });
    await settle(browser);
    await save(app, `${side}-restock-sent-${tag}`);
    // B162-09: «نقل بضاعة» from a product's details.
    await open();
    // The app side uses a product this place holds a stock row for (the window stays closed for one it does not).
    const rows = browser.locator('section[aria-label="أرصدة الأصناف"] tbody button[class*="productName"], section[aria-label="Product stock levels"] tbody button[class*="productName"]');
    await (side === 'ref' ? rows.first() : rows.filter({ hasText: 'Stock Transfer Test Tray' }).first()).tap();
    await screen.getByRole('dialog').getByRole('button', /^(نقل بضاعة|Transfer Stock)$/).tap();
    if (side === 'app') await expect(screen.getByRole('region', /أرصدة الصنف المختار|Selected product balances/)).toContainText('Stock Transfer Test Tray', { timeout: 15_000 });
    else await expect(screen.getByRole('dialog')).toBeVisible();
    await settle(browser);
    await save(app, `${side}-transfer-from-product-${tag}`);
  }
}

for (const [role, session] of [['branch', 'store-manager'], ['online', 'online-manager']] as const) {
  test(`#162 capture ${role}`, { session, timeout: 900_000 }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    await seedTransfers(app, browser, screen, role);
    for (const cell of CELLS) {
      const tag = `${role}-${cell.id}`;

      // B162-01/02: inventory tab.
      await openPrototype(app, browser, screen, role, INVENTORY_TAB, cell);
      await save(app, `ref-inventory-${tag}`);
      // B162-04/05: two products in the restock bar, then the review dialog.
      await screen.getByRole('button', ADD).first().tap();
      await screen.getByRole('button', ADD).first().tap();
      await save(app, `ref-restock-bar-${tag}`);
      await screen.getByRole('button', REVIEW).tap();
      await expect(screen.getByRole('dialog')).toBeVisible();
      await settle(browser);
      await save(app, `ref-restock-dialog-${tag}`);

      await openApp(app, browser, '/store/?page=products&tab=inventory', cell);
      await expect(main.getByRole('button', ADD).first()).toBeVisible({ timeout: 15_000 });
      await save(app, `app-inventory-${tag}`);
      await main.getByRole('button', ADD).first().tap();
      await main.getByRole('button', ADD).first().tap();
      await save(app, `app-restock-bar-${tag}`);
      await main.getByRole('button', REVIEW).tap();
      await expect(screen.getByRole('dialog')).toBeVisible();
      await settle(browser);
      await save(app, `app-restock-dialog-${tag}`);

      // B162-06/07: transfers tab, then B162-09: the transfer dialog with a chosen product.
      await openPrototype(app, browser, screen, role, TRANSFERS_TAB, cell);
      await save(app, `ref-transfers-${tag}`);
      if (role === 'branch') {
        // The prototype's sample transfer TR-0204: dispatch from «الميدان», then a partial receipt at «باب توما».
        await screen.getByRole('button', /^(تأكيد إرسال|Confirm Dispatch)/).tap();
        await settle(browser);
        await save(app, `ref-transfer-in-transit-${tag}`);
        await screen.getByLabel(/فرعك الحالي|Your branch/).selectOption({ index: 1 });
        await screen.getByLabel(/الكمية المستلمة الآن|Received qty/).fill('1');
        await screen.getByRole('button', /تأكيد استلام الكمية|Confirm Received Qty/).tap();
        await settle(browser);
        await save(app, `ref-transfer-shortage-${tag}`);
        await openPrototype(app, browser, screen, role, TRANSFERS_TAB, cell);
      }
      await screen.getByRole('button', TRANSFER).tap();
      // The prototype dialog opens with its sample product already chosen.
      await expect(screen.getByRole('dialog')).toBeVisible();
      await settle(browser);
      await save(app, `ref-transfer-dialog-${tag}`);

      await openApp(app, browser, '/store/?page=products&tab=transfers', cell);
      await expect(main.getByRole('heading', /تحويلات البضاعة|Stock Transfers/, { level: 2 })).toBeVisible({ timeout: 15_000 });
      await settle(browser);
      await save(app, `app-transfers-${tag}`);
      if (role === 'branch') {
        // Sender view: transfer A in transit (B awaiting stays above it).
        await main.getByRole('article').filter({ hasText: /بالطريق|In Transit/ }).first().scrollIntoView();
        await save(app, `app-transfer-in-transit-${tag}`);
      }
      if (role === 'online') {
        // Receiver view of transfer A after 1 of 2 was received (TR-0001, created first).
        await main.getByRole('article').filter({ hasText: 'TR-0001' }).scrollIntoView();
        await save(app, `app-transfer-shortage-${tag}`);
      }
      await main.getByRole('button', TRANSFER).tap();
      const appDialog = screen.getByRole('dialog');
      await appDialog.getByLabel(/ابحث عن الصنف|Search/).fill('a');
      await appDialog.getByRole('option').first().tap();
      await settle(browser);
      await save(app, `app-transfer-dialog-${tag}`);

      // B162-10: daily log (reference captured by the R-INV script).
      await openApp(app, browser, '/store/daily-log', cell);
      await save(app, `app-daily-log-${tag}`);

      if (EXTRA.includes(cell.id)) await captureStates(app, browser, screen, role, cell, tag);
    }
  });
}
