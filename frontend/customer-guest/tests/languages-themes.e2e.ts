import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';

// #201: every storefront page reads in both languages, both themes and on a phone. Each page
// opens at its own address, and its heading proves that it finished loading.
const PAGES = [
  { path: '/', ar: 'مقتنيات مختارة', en: 'Selected products' },
  { path: '/shop', ar: 'كل المنتجات', en: 'All products' },
  { path: '/categories', ar: 'التصنيفات', en: 'Categories' },
  { path: '/search?q=Copper%20Tray', ar: 'البحث في المتجر', en: 'Search the store' },
  { path: '/products/3', ar: 'منتجات مشابهة', en: 'Similar products' },
  { path: '/about', ar: 'رحلتنا', en: 'Our story' },
  { path: '/faq', ar: 'الأسئلة الشائعة', en: 'Frequently asked questions' },
  { path: '/privacy', ar: 'سياسة الخصوصية والشروط', en: 'Privacy Policy and Terms' },
  { path: '/return-policy', ar: 'سياسة الإرجاع', en: 'Return Policy' },
];
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

async function setPreferences({ app, browser }, language: 'ar' | 'en', theme: 'light' | 'dark' | 'system') {
  await app.open(`/faq?look=${language}-${theme}`);
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.customer.language.v1', lang);
    localStorage.setItem('damascene.auth.customer.theme.v1', mode);
  }, [language, theme]);
}

for (const language of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`storefront pages read well in ${language} and ${theme}`, async ({ app, browser, screen }) => {
      // The device asks for the other theme: the customer's own choice wins.
      await browser.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      await browser.setViewport(DESKTOP);
      await setPreferences({ app, browser }, language, theme);
      const problems: string[] = [];
      for (const page of PAGES) {
        await app.open(page.path);
        await expect(screen.getByRole('main').getByRole('heading', page[language], { exact: true }).first())
          .toBeVisible({ timeout: 15_000 });
        for (const viewport of [DESKTOP, PHONE]) {
          await browser.setViewport(viewport);
          const look = await browser.evaluate(readPageLook);
          problems.push(...lookProblems(look, { language, theme, where: `${page.path} at ${viewport.width}px` }));
        }
        await browser.setViewport(DESKTOP);
      }
      expect(problems.join('\n')).toBe('');
    });
  }
}

test('the storefront follows the device theme until the customer chooses one', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ colorScheme: 'dark' });
  await setPreferences({ app, browser }, 'en', 'system');
  await app.open('/');
  await expect(screen.getByRole('heading', 'Selected products')).toBeVisible({ timeout: 15_000 });
  expect((await browser.evaluate(readPageLook)).brightness).toBeLessThan(0.05);
  await browser.emulateMedia({ colorScheme: 'light' });
  expect((await browser.evaluate(readPageLook)).brightness).toBeGreaterThan(0.7);
});
