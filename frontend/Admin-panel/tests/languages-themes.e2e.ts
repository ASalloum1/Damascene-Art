import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';

// #201: every admin page reads in both languages, both themes and on a phone.
const PAGES = [
  '', 'users', 'stores', 'products', 'products?tab=warehouse', 'products?tab=transfers', 'products?tab=requests',
  'categories', 'orders', 'orders?tab=all-orders', 'special-requests', 'daily-log', 'expenses-vendors',
  'reports', 'reports?tab=treasury', 'reports?tab=settlements', 'treasury-management', 'marketing-scene',
  'reviews', 'coupons', 'messages', 'messages?tab=support', 'profile', 'notifications',
];
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

for (const language of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`admin pages read well in ${language} and ${theme}`, { session: 'admin', timeout: 240_000 }, async ({ app, browser }) => {
      // The device asks for the other theme: the choice in the account menu wins.
      await browser.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      await app.open('/');
      await browser.evaluate(([lang, mode]) => {
        localStorage.setItem('damascene.auth.staff.language.v1', lang);
        localStorage.setItem('damascene.auth.staff.theme.v1', mode);
      }, [language, theme]);
      const problems: string[] = [];
      for (const page of PAGES) {
        await browser.setViewport(DESKTOP);
        await app.open(`/${page}`);
        for (const viewport of [DESKTOP, PHONE]) {
          await browser.setViewport(viewport);
          const look = await browser.evaluate(readPageLook);
          problems.push(...lookProblems(look, { language, theme, where: `/${page} at ${viewport.width}px`, path: `/${page.split('?')[0]}` }));
        }
      }
      expect(problems.join('\n')).toBe('');
    });
  }
}

test('the admin pages look the same on a dark device as with the dark choice', { session: 'admin', timeout: 120_000 }, async ({ app, browser }) => {
  await app.open('/');
  const looks: Record<string, unknown[]> = { system: [], dark: [] };
  for (const theme of ['system', 'dark'] as const) {
    await browser.emulateMedia({ colorScheme: theme === 'system' ? 'dark' : 'light' });
    await browser.evaluate((mode) => localStorage.setItem('damascene.auth.staff.theme.v1', mode), theme);
    for (const page of ['', 'products', 'orders', 'daily-log', 'reports', 'treasury-management', 'marketing-scene', 'messages']) {
      await app.open(`/${page}`);
      const { brightness, lightAreas, lowContrast } = await browser.evaluate(readPageLook);
      looks[theme].push({ page, brightness, lightAreas, lowContrast });
    }
  }
  expect(looks.system).toEqual(looks.dark);
});
