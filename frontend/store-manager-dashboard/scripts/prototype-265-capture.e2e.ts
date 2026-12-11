// PROTOTYPE ONLY (#265): captures every variant of «المبيعات» and «المستحقّات» for the
// branch manager, the online manager and the admin, in Arabic light at 1440×900 and
// English dark at 390×844, each as the first screen and as the full page.
// Not a test: scripts/prototype-265-capture.sh copies it into tests/ for one run on the
// E2E stack with PROTOTYPE_265_SEED=1, then removes the copy. Locators only, no model.
import { copyFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const outDir = process.env.PROTOTYPE_265_CAPTURE_DIR
  || path.join(os.homedir(), '.cache', 'damascene-art', 'spec157', 'prototypes', '265');

const ROLES = [
  { id: 'branch', credential: 'manager', base: '/store/reports', landing: '/store/' },
  { id: 'online', credential: 'online', base: '/store/reports', landing: '/store/' },
  { id: 'admin', credential: 'admin', base: '/admin/reports', landing: '/admin/' },
] as const;
const TABS = [
  { id: 'sales', tab: 'sales' },
  { id: 'receivables', tab: 'settlements' },
] as const;
const MODES = [
  { id: 'ar-light-1440', language: 'ar', theme: 'light', width: 1440, height: 900 },
  { id: 'en-dark-390', language: 'en', theme: 'dark', width: 390, height: 844 },
] as const;

test('prototype 265: capture every report variant for the three roles', { tags: ['prototype-capture'], timeout: 1_200_000, video: 'off' }, async ({ app, browser, screen }) => {
  mkdirSync(outDir, { recursive: true });
  for (const [index, role] of ROLES.entries()) {
    if (index > 0) await browser.clearCookies();
    await browser.setViewport({ width: 1440, height: 900 });
    await app.open('/staff/login');
    const account = credentials.user(role.credential);
    await screen.getByLabel(/البريد الإلكتروني|Email/).fill(account.username);
    await screen.getByLabel(/كلمة المرور|Password/).fill(account.password);
    await screen.getByRole('button', /تسجيل الدخول|Sign in|Log in/).tap();
    await expect(browser).toHaveURL(role.landing, { timeout: 20_000 });

    for (const mode of MODES) {
      await browser.emulateMedia({ colorScheme: mode.theme });
      await browser.evaluate(([language, theme]) => {
        localStorage.setItem('damascene.auth.staff.language.v1', language);
        localStorage.setItem('damascene.auth.staff.theme.v1', theme);
      }, [mode.language, mode.theme]);
      for (const tab of TABS) {
        for (const variant of ['A', 'B', 'C']) {
          await browser.setViewport({ width: mode.width, height: mode.height });
          await app.open(`${role.base}?tab=${tab.tab}&variant=${variant}`);
          await expect(screen.getByRole('region', 'Prototype switcher')).toBeVisible({ timeout: 20_000 });
          // Wait for the data: no loading status left on the page, fonts ready.
          await expect.poll(() => browser.evaluate(() => document.fonts.status === 'loaded'
            && !Array.from(document.querySelectorAll('[role="status"]')).some((node) => /تحميل|Loading/.test(node.textContent || ''))), { timeout: 30_000 }).toBe(true);
          await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
          const name = `${role.id}-${tab.id}-${variant}-${mode.id}`;
          copyFileSync(await app.screenshot(name), path.join(outDir, `${name}.png`));
          // The full page: grow the viewport by what the app's scrolling area hides.
          const extra = await browser.evaluate(() => {
            let hidden = document.documentElement.scrollHeight - window.innerHeight;
            for (const element of Array.from(document.querySelectorAll('*'))) {
              if (/(auto|scroll)/.test(getComputedStyle(element).overflowY)) hidden = Math.max(hidden, element.scrollHeight - element.clientHeight);
            }
            return hidden;
          });
          if (extra > 0) {
            await browser.setViewport({ width: mode.width, height: Math.min(mode.height + extra, 7000) });
            await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
            copyFileSync(await app.screenshot(`${name}-full`), path.join(outDir, `${name}-full.png`));
          }
        }
      }
    }
  }
});
