// #162 design comparison, Admin side (stores manager) and the R-INV daily-log reference.
// Copy to frontend/Admin-panel/tests/zz-162-capture.e2e.ts and run with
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
  await app.open('/');
  await browser.evaluate(([language, theme]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', language);
    localStorage.setItem('damascene.auth.staff.theme.v1', theme);
    return true;
  }, [cell.lang, cell.theme]);
  await app.open(path);
  await settle(browser);
}

const INV_URL = process.env.INV_URL ?? '';
const INVENTORY_TAB = /^(المخزون والمستودع|Inventory & Warehouse)$/;
const TRANSFERS_TAB = /^(التحويلات|Transfers)$/;
const TRANSFER = /^(نقل بضاعة|Transfer Stock)$/;
const BATCH_GRANT = /^(منح المتجر الإلكتروني|Grant to online store)$/;

test('#162 capture admin', { session: 'admin', timeout: 900_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // One real transfer awaiting its sender, like the prototype's sample TR-0204.
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'نقل بضاعة').tap();
  const seed = screen.getByRole('dialog', 'نقل بضاعة');
  await seed.getByLabel('ابحث عن الصنف بالاسم أو الرقم').fill('Mosaic Mirror');
  await seed.getByRole('option', /Mosaic Mirror/).tap();
  await seed.getByLabel('من موقع').selectOption({ label: 'المستودع المركزي' });
  await seed.getByLabel('إلى موقع').selectOption({ label: 'Damascene Art Downtown' });
  await seed.getByLabel('الكمية').fill('2');
  await seed.getByRole('button', 'إنشاء تحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  for (const cell of CELLS) {
    const tag = `admin-${cell.id}`;

    // B162-03: «المخزون والمستودع» and the grant windows (R-130 §3, no prototype: app only).
    await openPrototype(app, browser, screen, 'stores', INVENTORY_TAB, cell);
    await save(app, `ref-inventory-${tag}`);
    await openApp(app, browser, '/products?tab=warehouse', cell);
    await expect(main.getByRole('button', /^(تعديل المنحة|Edit grant):/).first()).toBeVisible({ timeout: 15_000 });
    await save(app, `app-inventory-${tag}`);
    await browser.locator('main button[aria-label^="تعديل المنحة"]:not([disabled]), main button[aria-label^="Edit grant"]:not([disabled])').first().tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await settle(browser);
    await save(app, `app-grant-one-${tag}`);
    await openApp(app, browser, '/products?tab=warehouse', cell);
    await main.getByRole('button', BATCH_GRANT).tap();
    await expect(screen.getByRole('dialog')).toBeVisible();
    await settle(browser);
    await save(app, `app-grant-batch-${tag}`);
    if ((process.env.CAPTURE_EXTRA ?? 'AL-D,ED-P').split(',').includes(cell.id)) {
      // R-130 §3: a changed quantity enables the preview; an amount above the warehouse stock errors inline.
      await screen.getByRole('dialog').getByRole('button', /^(زيادة منحة|Increase )/).first().tap();
      await settle(browser);
      await save(app, `app-grant-changed-${tag}`);
      await browser.locator('[role="dialog"] input[inputmode="numeric"]').first().fill('999');
      await settle(browser);
      await save(app, `app-grant-error-${tag}`);
      await openApp(app, browser, '/products?tab=warehouse', cell);
      await main.getByRole('button', BATCH_GRANT).tap();
      await screen.getByRole('dialog').getByRole('button', /^(زيادة منحة|Increase )/).first().tap();
      await screen.getByRole('button', /^(معاينة|Preview) \(\d+\)$/).tap();
      await settle(browser);
      await save(app, `app-grant-preview-${tag}`);
    }
    // «إضافة دفعة» from the product details (DirectAddStock), with its QR card.
    await openApp(app, browser, '/products?tab=warehouse', cell);
    await main.getByRole('button', /^Mosaic Mirror/).tap();
    await screen.getByRole('dialog').getByRole('button', /^(إضافة دفعة|Add Batch)$/).tap();
    await expect(screen.getByRole('dialog')).toContainText('QR-DA-001');
    await settle(browser);
    await save(app, `app-add-batch-${tag}`);

    // B162-08/09: transfers and the transfer dialog with a chosen product.
    await openPrototype(app, browser, screen, 'stores', TRANSFERS_TAB, cell);
    await save(app, `ref-transfers-${tag}`);
    await screen.getByRole('button', TRANSFER).tap();
    // The prototype dialog opens with its sample product already chosen.
    await expect(screen.getByRole('dialog')).toBeVisible();
    await settle(browser);
    await save(app, `ref-transfer-dialog-${tag}`);
    await openApp(app, browser, '/products?tab=transfers', cell);
    await expect(main.getByRole('heading', /تحويلات البضاعة|Stock Transfers/, { level: 2 })).toBeVisible({ timeout: 15_000 });
    await settle(browser);
    await save(app, `app-transfers-${tag}`);
    await main.getByRole('button', TRANSFER).tap();
    const appDialog = screen.getByRole('dialog');
    await appDialog.getByLabel(/ابحث عن الصنف|Search/).fill('a');
    await appDialog.getByRole('option').first().tap();
    await settle(browser);
    await save(app, `app-transfer-dialog-${tag}`);

    // B162-10: daily log with the site filter.
    await openApp(app, browser, '/daily-log', cell);
    await save(app, `app-daily-log-${tag}`);

    // R-INV «حركة اليوم» (the reference is Arabic and light only).
    if (INV_URL && cell.lang === 'ar' && cell.theme === 'light') {
      await browser.setViewport({ width: cell.width, height: cell.height });
      await app.open(`${INV_URL}/?prototype=product-management&variant=A`);
      await screen.getByRole('button', 'حركة اليوم').first().tap();
      await settle(browser);
      await save(app, `ref-daily-log-${cell.id}`);
    }
  }
});
