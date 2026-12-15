// Run from frontend/store-manager-dashboard as documented in 159.md.
// The unchanged branch dashboard and the storefront use the same seeded origin.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const source = 'a87bcdf0ed48520054bbd5b75fc95c3794c305e6';
const database = process.env.E2E_DATABASE_PATH;
if (!database) throw new Error('Provide a fresh E2E_DATABASE_PATH.');
execFileSync('git', ['diff', '--exit-code', '--quiet', source, '--', 'src', '../shared/StaffRouteStatus.jsx', '../shared/StaffRouteStatus.css']);
const config = pathToFileURL(resolve('e2e.config.ts'));
const { chromium } = createRequire(config)('playwright-core');
const { credentials } = (await import(config)).default;

const socket = createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const { port } = socket.address();
await new Promise(resolve => socket.close(resolve));
const baseURL = `http://127.0.0.1:${port}`;
const stack = spawn(process.execPath, ['scripts/e2e-stack.js'], {
  env: { ...process.env, PORT: String(port), E2E_STANDALONE: 'false' },
  stdio: 'ignore',
});
const exited = once(stack, 'exit');

async function signIn(page, actor, home) {
  const { username, password } = credentials[actor];
  await page.goto(actor === 'customer' ? '/login' : '/staff/login');
  await page.getByLabel('البريد الإلكتروني').fill(username);
  await page.getByLabel('كلمة المرور', { exact: true }).fill(password).catch(() => {
    throw new Error(`signIn: could not fill credential for ${actor}`);
  });
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await page.waitForURL(home);
}

async function capture(page, path, file) {
  await page.goto(path);
  const card = page.locator('main [data-route-status="404"]');
  await card.getByRole('button').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  const metrics = await card.evaluate(element => ({
    viewport: [innerWidth, innerHeight],
    lang: document.documentElement.lang,
    direction: getComputedStyle(element).direction,
    overflow: document.documentElement.scrollWidth - innerWidth,
    surface: getComputedStyle(element.firstElementChild).backgroundColor,
    title: element.querySelector('h2').innerText,
  }));
  console.log(file, JSON.stringify(metrics));
  await page.screenshot({ path: join(dirname(database), file), animations: 'disabled' });
}

let browser;
try {
  const deadline = Date.now() + 120_000;
  while (!(await fetch(baseURL + '/__e2e/ready').catch(() => null))?.ok) {
    if (stack.exitCode !== null || Date.now() >= deadline) throw new Error('E2E stack unavailable');
    await delay(250);
  }
  browser = await chromium.launch();
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
  await signIn(page, 'manager', '/store/');
  let signedIn = false;
  for (const [language, theme, width, actor] of [
    ['ar', 'light', 1440, 'guest'],
    ['ar', 'light', 390, 'guest'],
    ['en', 'dark', 390, 'guest'],
    ['en', 'dark', 1440, 'guest'],
    ['ar', 'dark', 390, 'customer'],
    ['en', 'light', 1440, 'customer'],
  ]) {
    if (actor === 'customer' && !signedIn) {
      await page.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'ar'));
      await signIn(page, actor, '/account');
      signedIn = true;
    }
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.evaluate(({ language, theme }) => {
      for (const scope of ['staff', 'customer']) {
        localStorage.setItem(`damascene.auth.${scope}.language.v1`, language);
        localStorage.setItem(`damascene.auth.${scope}.theme.v1`, theme);
      }
    }, { language, theme });
    const name = `404-${language}-${theme}-${width}-${actor}`;
    await capture(page, '/store/nonexistent-route', name + '-staff.png');
    await capture(page, '/unknown-storefront-route', name + '-shop.png');
    execFileSync('magick', [
      join(dirname(database), name + '-staff.png'), join(dirname(database), name + '-shop.png'),
      '+append', '-strip', '-quality', '83', join(import.meta.dirname, name + '.jpg'),
    ]);
    await page.locator('main [data-route-status="404"] button').click();
    await page.waitForURL('/');
  }
} finally {
  await browser?.close();
  stack.kill('SIGTERM');
  await exited;
}
