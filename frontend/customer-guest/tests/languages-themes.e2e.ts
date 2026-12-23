import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';
import { addProductToCart, emptyCart } from './support/customer-api.ts';

// #201: every storefront page reads in both languages, both themes and on a phone. Each page
// opens at its own address. A second value is the heading that proves its content arrived.
const VISITOR_PAGES = [
  ['/', { ar: 'مقتنيات مختارة', en: 'Selected products' }],
  ['/shop', { ar: 'كل المنتجات', en: 'All products' }],
  ['/categories', { ar: 'التصنيفات', en: 'Categories' }],
  ['/categories/1'],
  ['/search?q=Copper%20Tray', { ar: 'البحث في المتجر', en: 'Search the store' }],
  ['/products/3', { ar: 'منتجات مشابهة', en: 'Similar products' }],
  ['/about', { ar: 'رحلتنا', en: 'Our story' }],
  ['/faq', { ar: 'الأسئلة الشائعة', en: 'Frequently asked questions' }],
  ['/privacy', { ar: 'سياسة الخصوصية والشروط', en: 'Privacy Policy and Terms' }],
  ['/return-policy', { ar: 'سياسة الإرجاع', en: 'Return Policy' }],
  ['/branches'],
  ['/login'],
  ['/register'],
  ['/check-email', { ar: 'افتح بريدك الإلكتروني', en: 'Check your email' }],
  ['/activate', { ar: 'هذا الرابط لا يعمل', en: 'This link does not work' }],
  ['/forgot-password', { ar: 'نسيت كلمة المرور؟', en: 'Forgot your password?' }],
  ['/reset-password', { ar: 'هذا الرابط لم يعد يعمل', en: 'This link no longer works' }],
  ['/confirm-email', { ar: 'هذا الرابط لا يعمل', en: 'This link does not work' }],
  ['/staff/login'],
  ['/no-such-page'],
] as const;
const CUSTOMER_PAGES = [
  ['/account'], ['/addresses'], ['/orders'], ['/reviews'], ['/wishlist'], ['/cart'], ['/checkout'], ['/confirmation'],
  ['/custom-order'], ['/contact'], ['/visual-search'], ['/scene-editor'],
] as const;
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

function savePreferences(browser: Browser, language: 'ar' | 'en', theme: 'light' | 'dark' | 'system') {
  return browser.evaluate(([lang, mode]) => {
    for (const scope of ['customer', 'staff']) {
      localStorage.setItem(`damascene.auth.${scope}.language.v1`, lang);
      localStorage.setItem(`damascene.auth.${scope}.theme.v1`, mode);
    }
  }, [language, theme]);
}

async function expectPagesToRead({ app, browser, screen }, pages: typeof VISITOR_PAGES | typeof CUSTOMER_PAGES, language: 'ar' | 'en', theme: 'light' | 'dark') {
  const problems: string[] = [];
  for (const [address, heading] of pages) {
    await browser.setViewport(DESKTOP);
    await app.open(address);
    if (heading) {
      await expect(screen.getByRole('main').getByRole('heading', heading[language], { exact: true }).first())
        .toBeVisible({ timeout: 15_000 });
    }
    for (const viewport of [DESKTOP, PHONE]) {
      await browser.setViewport(viewport);
      const look = await browser.evaluate(readPageLook);
      problems.push(...lookProblems(look, { language, theme, where: `${address} at ${viewport.width}px`, path: address.split('?')[0], emptyFields: false }));
    }
  }
  expect(problems.join('\n')).toBe('');
}

for (const language of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    // The device asks for the other theme: the customer's own choice wins.
    const device = theme === 'dark' ? 'light' : 'dark';

    test(`storefront pages read well in ${language} and ${theme}`, { timeout: 180_000 }, async ({ app, browser, screen }) => {
      await browser.emulateMedia({ colorScheme: device });
      await app.open('/faq');
      await savePreferences(browser, language, theme);
      await expectPagesToRead({ app, browser, screen }, VISITOR_PAGES, language, theme);
    });

    test(`a customer's pages read well in ${language} and ${theme}`, { session: 'customer', timeout: 180_000 }, async ({ app, browser, screen }) => {
      await browser.emulateMedia({ colorScheme: device });
      await app.open('/faq');
      await emptyCart(browser);
      try {
        await addProductToCart(browser, 'Wooden Box');
        await savePreferences(browser, language, theme);
        await expectPagesToRead({ app, browser, screen }, CUSTOMER_PAGES, language, theme);
      } finally {
        await emptyCart(browser);
      }
    });
  }
}

test('the storefront follows the device theme until the customer chooses one', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/faq');
  await savePreferences(browser, 'en', 'system');
  await app.open('/');
  await expect(screen.getByRole('heading', 'Selected products')).toBeVisible({ timeout: 15_000 });
  expect((await browser.evaluate(readPageLook)).brightness).toBeLessThan(0.05);
  await browser.emulateMedia({ colorScheme: 'light' });
  expect((await browser.evaluate(readPageLook)).brightness).toBeGreaterThan(0.7);
});
