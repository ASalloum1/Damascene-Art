import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';

// #201: every manager page reads in both languages, both themes and on a phone.
const PAGES = {
  'store-manager': [
    '', 'products', 'products?tab=inventory', 'products?tab=transfers', 'products?tab=requests', 'fulfillment-tasks',
    'pos', 'returns', 'daily-log', 'expenses-vendors', 'reports', 'reports?tab=treasury', 'reports?tab=settlements',
    'marketing-scene', 'messages', 'profile', 'notifications',
  ],
  'online-manager': [
    '', 'products', 'products?tab=inventory', 'products?tab=transfers', 'products?tab=review-requests',
    'products?tab=my-requests', 'orders', 'orders?tab=returns', 'daily-log', 'expenses-vendors', 'reports',
    'reports?tab=treasury', 'reports?tab=settlements', 'marketing-scene', 'reviews', 'coupons', 'messages',
    'messages?tab=support', 'profile', 'notifications',
  ],
} as const;
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

for (const language of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    for (const role of ['store-manager', 'online-manager'] as const) test(`${role} pages read well in ${language} and ${theme}`, { session: role, timeout: 240_000 }, async ({ app, browser }) => {
      // The device asks for the other theme: the choice in the account menu wins.
      await browser.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      await app.open('/store/');
      await browser.evaluate(([lang, mode]) => {
        localStorage.setItem('damascene.auth.staff.language.v1', lang);
        localStorage.setItem('damascene.auth.staff.theme.v1', mode);
      }, [language, theme]);
      const problems: string[] = [];
      for (const page of PAGES[role]) {
        await browser.setViewport(DESKTOP);
        await app.open(`/store/${page}`);
        for (const viewport of [DESKTOP, PHONE]) {
          await browser.setViewport(viewport);
          const look = await browser.evaluate(readPageLook);
          problems.push(...lookProblems(look, { language, theme, where: `/store/${page} at ${viewport.width}px`, path: `/store/${page.split('?')[0]}` }));
        }
      }
      expect(problems.join('\n')).toBe('');
    });
  }
}

// These two open without a manager's session: the phone pairs with a code, and login comes first.
test('the phone scanner and the login page read well in both languages and themes', { timeout: 120_000 }, async ({ app, browser }) => {
  const problems: string[] = [];
  for (const language of ['ar', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await browser.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      for (const path of ['/store/phone-scanner', '/staff/login']) {
        await app.open(path);
        await browser.evaluate(([lang, mode]) => {
          localStorage.setItem('damascene.auth.staff.language.v1', lang);
          localStorage.setItem('damascene.auth.staff.theme.v1', mode);
        }, [language, theme]);
        await app.open(path);
        await browser.setViewport(PHONE);
        const look = await browser.evaluate(readPageLook);
        problems.push(...lookProblems(look, { language, theme, where: `${path} in ${language} and ${theme}`, path }));
        const title = await browser.evaluate(() => document.title);
        if (language === 'en' && /[\u0600-\u06FF]/.test(title)) problems.push(`${path}: title ${title}`);
      }
    }
  }
  expect(problems.join('\n')).toBe('');
});
