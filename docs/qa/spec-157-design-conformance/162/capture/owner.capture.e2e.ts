// #162, owner review on 2026-12-13. Copy into one app's tests folder at a time.
// The scene editor is the approved grid source. R-RS has no Q70 modals, so
// capture its actual transfer card and its scoped stock block for context.
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { copyFileSync, mkdirSync } from 'node:fs';

const { CAPTURE_DIR, CAPTURE_APP, PROTO_URL } = process.env;
if (!CAPTURE_DIR || !['customer', 'store'].includes(CAPTURE_APP ?? '')) {
  throw new Error('Provide CAPTURE_DIR and CAPTURE_APP (customer or store).');
}
mkdirSync(CAPTURE_DIR, { recursive: true });

async function save(app, browser, name) {
  await browser.evaluate(async () => {
    await document.fonts.ready;
    const region = document.querySelector('[role="dialog"]') || document;
    await Promise.all([...region.querySelectorAll('img')].filter((image) =>
      image.getBoundingClientRect().top < window.innerHeight
    ).map((image) => image.decode().catch(() => undefined)));
    await Promise.all(document.getAnimations().filter((animation) =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime)
    ).map((animation) => animation.finished.catch(() => undefined)));
    return true;
  });
  copyFileSync(await app.screenshot(name), `${CAPTURE_DIR}/${name}.png`);
}

const viewport = { width: 1440, height: 900 };
if (CAPTURE_APP === 'customer') {
  test('#162 catalog grid reference', { session: 'customer' }, async ({ app, browser, screen }) => {
    await browser.setViewport(viewport);
    await app.open('/');
    for (const theme of ['light', 'dark']) {
      await browser.evaluate((mode) => {
        localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
        localStorage.setItem('damascene.auth.customer.theme.v1', mode);
        return true;
      }, theme);
      await app.open('/scene-editor');
      await screen.getByRole('main').getByRole('button', 'اختيار من الكتالوج').tap();
      const catalog = screen.getByRole('dialog', 'اختر منتجاً من الكتالوج');
      await expect(catalog.getByRole('option').first()).toBeVisible();
      await save(app, browser, theme === 'light' ? 'ref-transfer-grid-light' : 'ref-refill-grid-dark');
    }
  });
} else {
  if (!PROTO_URL) throw new Error('Provide the R-RS Vite URL in PROTO_URL.');
  test('#162 R-RS branch context', { session: 'store-manager' }, async ({ app, browser, screen }) => {
    await browser.setViewport(viewport);
    await app.open(`${PROTO_URL}/?prototype=product-management`);
    await screen.getByLabel('الدور الحالي').selectOption({ label: 'مدير الفرع' });
    const tabs = screen.getByRole('navigation', /أقسام إدارة المنتجات/);
    await tabs.getByRole('button', /^التحويلات$/).tap();
    await expect(screen.getByRole('button', /^تأكيد إرسال/)).toBeVisible();
    await screen.getByRole('button', /^نقل بضاعة$/).tap();
    const modal = screen.getByRole('dialog');
    await expect(modal).toBeVisible();
    await save(app, browser, 'ref-create-light');
    await modal.press('Escape');
    await screen.getByRole('button', /^تأكيد إرسال/).tap();
    await expect(screen.getByRole('article').first()).toContainText('بالطريق');
    await save(app, browser, 'ref-history-light');
    await screen.getByRole('button', /^نقل بضاعة$/).tap();
    await expect(modal.getByRole('region', 'الأرصدة حسب الصلاحية')).toBeVisible();
    await browser.evaluate(() => {
      document.querySelector('[aria-label="الأرصدة حسب الصلاحية"]')!.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return true;
    });
    await save(app, browser, 'ref-balances-light');
    await modal.press('Escape');
    await tabs.getByRole('button', /^المخزون$/).tap();
    await screen.getByLabel('بحث في أرصدة الأصناف').fill('DA-412');
    await browser.locator('section[aria-label="أرصدة الأصناف"] tbody button[class*="productName"]').first().tap();
    await expect(modal.getByRole('button', 'نقل بضاعة')).toBeVisible();
    await save(app, browser, 'ref-zero-stock-light');
  });

  test('#162 branch transfer and refill windows', { session: 'store-manager' }, async ({ app, browser, screen }) => {
    await browser.setViewport(viewport);
    await app.open('/store/');
    await browser.evaluate(() => {
      localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
      localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
      return true;
    });
    await app.open('/store/products?tab=transfers');
    const main = screen.getByRole('main');
    const modal = screen.getByRole('dialog');
    await main.getByRole('button', 'نقل بضاعة').tap();
    const choose = modal.getByRole('button', 'اختر المنتج');
    await expect(choose).toBeVisible();
    await save(app, browser, 'app-create-light');
    await choose.tap();
    await expect(modal.getByRole('option').first()).toBeVisible();
    await save(app, browser, 'app-transfer-grid-light');
    await modal.getByRole('option', /Stock Transfer Test Tray/).tap();
    await modal.getByLabel('إلى موقع').selectOption({ label: 'المتجر الإلكتروني' });
    await modal.getByLabel('الكمية').fill('2');
    await modal.getByRole('button', 'إنشاء تحويل').tap();
    const tray = main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
    await tray.getByRole('button', /^تأكيد إرسال/).tap();
    await expect(tray).toContainText('بالطريق');
    await tray.getByRole('button', /^سجل الحركة/).tap();
    await expect(modal.getByRole('list')).toBeVisible();
    await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toHaveCount(0, { timeout: 15_000 });
    await save(app, browser, 'app-history-light');
    await modal.press('Escape');
    await main.getByRole('button', 'عرض أرصدة المواقع').tap();
    await expect(modal.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' })).toContainText('2 قطعة');
    await save(app, browser, 'app-balances-light');
    await app.open('/store/products?tab=inventory');
    await main.getByRole('button', /^Fulfillment Test Bowl/).tap();
    await expect(modal.getByRole('button', 'نقل بضاعة')).toBeDisabled();
    await save(app, browser, 'app-zero-stock-light');
    await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.theme.v1', 'dark'));
    await app.open('/store/products?tab=inventory');
    await main.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' }).getByRole('button', 'إضافة للطلب').tap();
    await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (1)').tap();
    await modal.getByRole('button', 'إضافة منتج').tap();
    await expect(modal.getByRole('option').first()).toBeVisible();
    await save(app, browser, 'app-refill-grid-dark');
  });
}
