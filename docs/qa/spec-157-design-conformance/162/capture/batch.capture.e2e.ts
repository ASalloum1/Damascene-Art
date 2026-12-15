// Scripted comparison on the seeded E2E stacks. See ../../162.md for setup.
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { copyFileSync, mkdirSync } from 'node:fs';

const { PROTO_URL, CAPTURE_DIR, CAPTURE_APP } = process.env;
if (!PROTO_URL || !CAPTURE_DIR || !['admin', 'store'].includes(CAPTURE_APP ?? '')) {
  throw new Error('Provide PROTO_URL, CAPTURE_DIR and CAPTURE_APP (admin or store).');
}
mkdirSync(CAPTURE_DIR, { recursive: true });

const scenarios = [
  { role: 'branch', session: 'store-manager', label: 'مدير الفرع', cell: 'AL-D', product: 'Stock Transfer Test Tray' },
  { role: 'online', session: 'online-manager', label: 'مدير الأونلاين', cell: 'ED-P', product: 'Stock Transfer Test Tray' },
  { role: 'admin', session: 'admin', label: 'مدير المتاجر', cell: 'AL-D', product: 'Fulfillment Test Bowl' },
  { role: 'admin', session: 'admin', label: 'مدير المتاجر', cell: 'AD-D', product: 'Mosaic Mirror' },
];

for (const { role, session, label, cell, product } of scenarios) {
  const admin = role === 'admin';
  if (admin !== (CAPTURE_APP === 'admin')) continue;
  const batch = cell === 'AD-D';
  const phone = cell.endsWith('P');
  const language = cell.startsWith('E') ? 'en' : 'ar';
  const theme = cell.includes('D-') ? 'dark' : 'light';
  const inventory = admin ? 'المخزون والمستودع' : /^(المخزون|Inventory)$/;

  test(`#162 comparison ${role} ${cell}`, { session, timeout: 120_000 }, async ({ app, browser, screen }) => {
    await browser.setViewport(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    for (const side of ['ref', 'app']) {
      const save = async (state: string) => {
        await browser.evaluate(async () => {
          await document.fonts.ready;
          const modal = document.querySelector('[role="dialog"]')!;
          await Promise.all([...modal.querySelectorAll('img')].map(img => img.decode().catch(() => undefined)));
          await Promise.all(document.getAnimations().filter(animation =>
            Number.isFinite(animation.effect?.getComputedTiming().endTime)
          ).map(animation => animation.finished.catch(() => undefined)));
          return true;
        });
        const name = `${side}-${state}-${role}-${cell}`;
        copyFileSync(await app.screenshot(name), `${CAPTURE_DIR}/${name}.png`);
      };

      if (side === 'ref') {
        await app.open(`${PROTO_URL}/?prototype=product-management`);
        await screen.getByLabel('الدور الحالي').selectOption({ label });
        if (language === 'en') await screen.getByRole('button', 'التبديل إلى الإنكليزية').tap();
        if (theme === 'dark') await screen.getByRole('button', /تبديل المظهر|Toggle light\/dark theme/).tap();
        await screen.getByRole('navigation', /أقسام إدارة المنتجات|Products workspace tabs/).getByRole('button', inventory).tap();
        await browser.locator('section[aria-label="أرصدة الأصناف"] tbody button[class*="productName"], section[aria-label="Product stock levels"] tbody button[class*="productName"]').first().tap();
      } else {
        await app.open(admin ? '/' : '/store/');
        await browser.evaluate(([lang, mode]) => {
          localStorage.setItem('damascene.auth.staff.language.v1', lang);
          localStorage.setItem('damascene.auth.staff.theme.v1', mode);
          return true;
        }, [language, theme]);
        await app.open(admin ? '/products?tab=warehouse' : '/store/products?tab=inventory');
        const main = screen.getByRole('main');
        await main.getByLabel(/بحث في أرصدة الأصناف|Search stock items/).fill(product);
        await main.getByRole('button', new RegExp(`^${product}`)).first().tap();
      }

      const dialog = screen.getByRole('dialog');
      await dialog.getByRole('button', batch ? /^إضافة دفعة$/ : /^(نقل بضاعة|Transfer Stock)$/).tap();
      if (batch) {
        const code = dialog.getByText(/^QR-DA-\d+$/);
        await expect(code).toBeVisible();
        await code.scrollIntoView();
        await save('add-batch');
      } else {
        const search = dialog.getByLabel(/ابحث عن الصنف بالاسم أو الرقم|Search product by name or SKU/);
        await expect(search).toBeVisible({ timeout: 15_000 });
        if (side === 'app') await expect(dialog).toContainText(product);
        await save('transfer-from-product');
        if (admin) {
          const code = side === 'ref' ? 'DA-518' : 'DA-001';
          await search.fill(code);
          await expect(dialog.getByRole('option').first()).toContainText(code);
          await save('transfer-search');
        }
      }
    }
  });
}
