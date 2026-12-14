import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Copy into tests/ only for this comparison. Both sides use the same seeded
// responses with controlled text for the wrapping case. No request is modified.
const before = process.env.HUB_BEFORE === '1';
const labelsOnly = process.env.HUB_LABELS_ONLY === '1';
const IMG = process.env.HUB_IMG ?? 'http://127.0.0.1:48261';
const RS = process.env.HUB_RS ?? 'http://127.0.0.1:48262';
type Lang = 'ar' | 'en';
type Theme = 'light' | 'dark';

async function settle(browser) {
  await browser.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((image) => (image.complete ? null : image.decode().catch(() => null))));
    document.documentElement.style.scrollBehavior = 'auto';
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
}

async function shot({ app, browser }, name: string, anchor?: string) {
  await settle(browser);
  if (anchor) await browser.evaluate((selector: string) => {
    const target = document.querySelector(selector);
    if (!target) throw new Error('Missing capture anchor ' + selector);
    target.scrollIntoView({ behavior: 'instant', block: 'center' });
  }, anchor);
  await app.screenshot(name);
}

/** Opens a prototype page and applies its role, language and theme switches (prototype-only controls). */
async function openPrototype({ app, browser, screen }, url: string, lang: Lang, theme: Theme, role?: string) {
  await app.open(url);
  await expect(screen.getByRole('combobox', 'الدور الحالي')).toBeVisible({ timeout: 30_000 });
  if (role) {
    await browser.evaluate((value: string) => {
      const select = document.querySelector('select[aria-label="الدور الحالي"]') as HTMLSelectElement;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, role);
  }
  if (lang === 'en') await screen.getByRole('button', 'التبديل إلى الإنكليزية').tap();
  if (theme === 'dark') await screen.getByRole('button', lang === 'en' ? 'Toggle light/dark theme' : 'تبديل المظهر الفاتح والداكن').tap();
}

async function openApp({ app, browser, screen }, lang: Lang, theme: Theme, navItem: { ar: string; en: string }) {
  await app.open('/');
  await browser.evaluate(([language, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', language);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [lang, theme]);
  await browser.reload();
  const navigation = screen.getByRole('navigation').first();
  await expect(navigation.getByRole('button', navItem[lang])).toBeVisible({ timeout: 20_000 });
  await navigation.getByRole('button', navItem[lang]).tap();
  return screen.getByRole('main');
}

const PRODUCTS = { ar: 'إدارة المنتجات', en: 'Products' };

if (!labelsOnly) test('capture the same request list before and after the alignment fix', { session: 'admin' }, async (ctx) => {
  const { app, browser, screen } = ctx;
  await browser.setViewport({ width: 1440, height: 900 });
  const title = 'صندوق دمشقي من خشب الجوز المطعّم بالصدف الطبيعي';
  const store = 'معرض الفن الدمشقي للحرف اليدوية في سوق مدحت باشا بدمشق القديمة';
  await browser.route('**/api/admin/product-requests', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const seed = json.data.requests.find((row) => row.type === 'addition' && row.status === 'pending');
    if (!seed) throw new Error('Missing seeded intake');
    json.data.requests = [0, 1, 2].map((index) => ({
      ...seed,
      id: seed.id + index, number: 'PR-' + (812 + index),
      proposal: { ...seed.proposal, name: ['صينية نحاسية', title, 'علبة فسيفساء'][index] },
      store: { ...seed.store, name: index === 0 ? store : 'فرع الميدان' },
    }));
    await route.fulfill({ status: response.status, json });
  });
  const main = await openApp(ctx, 'ar', 'light', PRODUCTS);
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  await expect(main.getByRole('heading', title)).toBeVisible();
  await expect(main.getByText(store, { exact: false }).first()).toBeVisible();
  await settle(browser);
  // Check that the fixture reached the requested state. The owner judges alignment.
  const lines = await browser.evaluate((name: string) => {
    const title = [...document.querySelectorAll('main article h3')].find((node) => node.textContent === name)!;
    return Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));
  }, title);
  expect(lines).toBe(2);
  await app.screenshot('06-request-row--' + (before ? 'ref' : 'app'));
});

if (!before) test('capture approved hub prototypes and Admin windows', { session: 'admin' }, async (ctx) => {
  const { browser, screen } = ctx;
  await browser.setViewport({ width: 1440, height: 900 });
  const route = '/?prototype=product-management&section=products';
  const source = '[aria-label="ظهور منتجات المتاجر أونلاين"]';
  const dialog = screen.getByRole('dialog');
  const menu = async (target, action) => {
    await target.tap();
    await screen.getByRole('menuitem', action).tap();
    await expect(dialog).toBeVisible();
  };
  const dismiss = async () => {
    await browser.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  };
  await openPrototype(ctx, RS + route, 'ar', 'light', 'stores');
  await screen.getByRole('button', /مراجعة وطباعة/).tap();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', /زيادة عدد الملصقات/).last().tap();
  await shot(ctx, '02-batch-labels--ref');
  await openPrototype(ctx, IMG + route, 'ar', 'light', 'stores');
  if (labelsOnly) {
    await shot(ctx, '07-dedup-catalog--ref', 'main table tbody tr');
  } else {
    await shot(ctx, '01-catalog-priority--ref', source);
    const ref = screen.getByRole('main');
    const first = ref.getByRole('button', 'خيارات').first();
    await menu(first, 'إضافة دفعة');
    await shot(ctx, '03-existing-batch--ref');
    await dismiss();
    await ref.getByRole('button', 'إضافة منتج', { exact: true }).tap();
    await expect(dialog).toBeVisible();
    await shot(ctx, '04-new-product--ref', '[role="dialog"] form section:last-child');
    await dismiss();
    await menu(first, 'تعديل المنتج وصوره');
    await shot(ctx, '05-gallery--ref');
  }

  const main = await openApp(ctx, 'ar', 'light', PRODUCTS);
  await expect(main.getByRole('button', /^أولوية /).first()).toBeVisible();
  if (!labelsOnly) await shot(ctx, '01-catalog-priority--app', source);
  const search = main.getByLabel('بحث عن منتج أو رمز QR...');
  for (const product of ['Mosaic Mirror', 'Wooden Box']) {
    await search.fill(product);
    await main.getByRole('button', 'تحديد ملصق QR للصنف ' + product).tap();
  }
  await search.fill('');
  if (labelsOnly) await shot(ctx, '07-dedup-catalog--app', 'main table tbody tr');
  await main.getByRole('button', /مراجعة وطباعة/).tap();
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await shot(ctx, '02-batch-labels--app');
  if (labelsOnly) return;
  await dismiss();
  await main.getByRole('button', 'إلغاء تحديد الكل').tap();
  await search.fill('Mosaic Mirror');
  const options = main.getByRole('button', 'خيارات').first();
  await menu(options, 'إضافة دفعة');
  await expect(dialog.getByRole('img', 'رمز QR للصنف Mosaic Mirror')).toBeVisible();
  await shot(ctx, '03-existing-batch--app');
  await dismiss();
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  await expect(dialog.getByRole('button', 'مفعّل')).toBeVisible();
  await shot(ctx, '04-new-product--app', '[role="dialog"] form section:last-child');
  await dismiss();
  await search.fill('Copper Tray');
  await menu(options, 'تعديل المنتج وصوره');
  await expect(dialog.getByRole('article').first()).toBeVisible();
  await shot(ctx, '05-gallery--app');
});
