import assert from 'node:assert/strict';
import { appendFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { test } from '@e2e-dev/web';
import { chromium } from 'playwright-core';
import staff from '../e2e.config.ts';

// One context per role. Sharing a context is deliberate only for the two portal cookies.
/**
 * @typedef {import('playwright-core').Page} Page
 * @param {string} title
 * @param {(shop: {
 *   login: (role: keyof typeof staff.credentials | 'manager3', shared?: import('playwright-core').BrowserContext) => Promise<Page>,
 *   tab: (context: import('playwright-core').BrowserContext, role: string) => Promise<Page>,
 *   db: DatabaseSync,
 *   check: (page: Page, name: string, dir?: 'rtl'|'ltr') => Promise<void>,
 *   url: string
 * }) => Promise<void>} play
 */
export function journey(title, play) {
  test(title, { timeout: 240_000 }, async ({ app }) => {
    const url = app.baseUrl;
    const phone = process.env.JOURNEY_PHONE === '1';
    const output = dirname(process.env.E2E_DATABASE_PATH);
    // SQLite only. Observe the same committed rows the other roles see.
    const db = new DatabaseSync(process.env.E2E_DATABASE_PATH, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 5000');
    const browser = await chromium.launch();
    const pages = [];
    const errors = [];
    const log = line => appendFileSync(join(output, 'events.txt'), line + '\n');

    async function check(page, name, dir = 'rtl') {
      const state = await page.evaluate(() => ({
        width: innerWidth, content: document.documentElement.scrollWidth,
        dir: getComputedStyle(document.body).direction,
        invalid: document.body.innerText.match(/\b(?:NaN|undefined|in_store_damage|received)\b|[\u0660-\u0669\u06f0-\u06f9]/g),
      }));
      log(name + ' ' + new URL(page.url()).pathname + ' ' + JSON.stringify(state));
      await page.screenshot({ path: join(output, name + '.png') });
      assert.equal(state.dir, dir, name);
      assert.ok(state.content <= state.width, name + ' overflows');
      assert.equal(state.invalid, null, name);
    }

    async function tab(context, role) {
      const page = await context.newPage();
      pages.push(page);
      page.setDefaultTimeout(10_000);
      page.on('pageerror', error => errors.push(role + ' ' + error.name));
      page.on('console', event => { if (event.type() === 'error') log(role + ' console error ' + new URL(page.url()).pathname); });
      page.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (response.status() >= 400 || response.request().method() !== 'GET') log(role + ' ' + response.status() + ' ' + path);
        if (response.status() >= 500) errors.push(role + ' ' + response.status() + ' ' + path);
      });
      return page;
    }

    async function login(role, shared) {
      const context = shared ?? await browser.newContext({
        baseURL: url, locale: 'ar-SY', timezoneId: 'Asia/Damascus', isMobile: phone, hasTouch: phone,
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      });
      const page = await tab(context, role);
      const account = role === 'manager3'
        ? { ...staff.credentials.manager, username: 'manager3@example.com' }
        : staff.credentials[role];
      await page.goto(role === 'customer' ? '/login' : '/staff/login');
      await page.locator('input[type=email]').fill(account.username);
      await page.locator('input[type=password]').fill(account.password);
      await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
      await page.waitForURL(role === 'customer' ? '/account' : role === 'admin' ? '/admin/' : '/store/');
      await page.getByRole('main').waitFor();
      return page;
    }

    try {
      await play({ login, tab, db, check, url });
      assert.deepEqual(errors, []);
    } catch (error) {
      await Promise.all(pages.filter(page => !page.isClosed()).map(async (page, index) => {
        const file = join(output, 'failure-' + index);
        await page.screenshot({ path: file + '.png', timeout: 3000 }).catch(() => {});
        writeFileSync(file + '.txt', await page.locator('body').ariaSnapshot({ timeout: 3000 }).catch(() => ''));
      }));
      throw error;
    } finally {
      db.close();
      await browser.close();
    }
  });
}
