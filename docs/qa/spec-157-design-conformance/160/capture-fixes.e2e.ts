import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #160 design captures, store-manager dashboard: reference (prototype) then app for each state.
// Run it as README.md in this folder says: the prototypes serve from their pinned commits outside the
// repository; the app side comes from the E2E stack. Each screenshot is named `<pair>--ref` or `<pair>--app`;
// compose.py joins them side by side (reference left, app right).

const IMG = process.env.C160_PROTO_IMG ?? 'http://127.0.0.1:47160';
const PH = process.env.C160_PROTO_PH ?? 'http://127.0.0.1:47161';
type Lang = 'ar' | 'en';
type Theme = 'light' | 'dark';

async function settle(browser) {
  await browser.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((image) => (image.complete ? null : image.decode().catch(() => null))));
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
}

async function shot({ app, browser }, name: string) {
  await settle(browser);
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
  await app.open('/store/');
  await browser.evaluate(([language, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', language);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [lang, theme]);
  await browser.reload();
  const navigation = screen.getByRole('navigation', lang === 'en' ? 'Main navigation' : 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', navItem[lang])).toBeVisible({ timeout: 20_000 });
  await navigation.getByRole('button', navItem[lang]).tap();
  return screen.getByRole('main');
}

const PRODUCTS = { ar: 'إدارة المنتجات', en: 'Products' };

// #160 follow-up. Run as a single file with a fresh store-manager stack.
// Use only the reference's controls to create its synchronized phone state.
test('capture #160 dark branch menu', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const ctx = { app, browser, screen };
  await browser.setViewport({ width: 1440, height: 900 });
  await openPrototype(ctx, IMG + '/?prototype=product-management&section=products', 'ar', 'dark', 'branch');
  await screen.getByRole('main').getByRole('button', 'خيارات').first().tap();
  await expect(screen.getByRole('menu')).toBeVisible();
  await shot(ctx, 'fix-menu-ar-dark--ref');
  const main = await openApp(ctx, 'ar', 'dark', PRODUCTS);
  await main.getByRole('button', 'خيارات').first().tap();
  await expect(main.getByRole('menu')).toBeVisible();
  await shot(ctx, 'fix-menu-ar-dark--app');
});

test('capture #160 sale, expiry and scanner states', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const ctx = { app, browser, screen };
  const desktop = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844 };
  await browser.setViewport(desktop);
  await openPrototype(ctx, PH + '/?prototype=qr-phone-pairing', 'ar', 'light');
  await expect(screen.getByRole('button', 'رجوع للمنتجات')).toBeVisible();
  await shot(ctx, 'fix-pos-ar-light--ref');
  await browser.setViewport(phone);
  await expect(screen.getByRole('button', 'ربط الهاتف كقارئ')).toBeVisible();
  await shot(ctx, 'fix-pos-ar-light-phone--ref');
  await browser.setViewport(desktop);
  await screen.getByRole('button', 'ربط الهاتف كقارئ').tap();
  await screen.getByRole('button', 'محاكاة انتهاء المهلة').tap();
  await expect(screen.getByText('انتهت الصلاحية')).toBeVisible();
  await shot(ctx, 'fix-expired-ar-light--ref');
  await browser.keyboard.press('Escape');
  await browser.setViewport(phone);
  await app.open(PH + '/?prototype=qr-phone-scanner&lang=ar&theme=light');
  await expect(screen.getByRole('button', 'فتح رمز الاقتران على اللابتوب')).toBeVisible();
  await shot(ctx, 'fix-unpaired-ar-light--ref');
  await browser.setViewport(desktop);
  await screen.getByRole('button', 'فتح رمز الاقتران على اللابتوب').tap();
  await screen.getByRole('button', 'ربط الهاتف كقارئ').tap();
  await screen.getByRole('button', 'محاكاة مسح رمز الاقتران الآن').tap();
  await expect(screen.getByText('تم اقتران الهاتف بنجاح بصلاحية مسح فقط')).toBeVisible();
  await browser.keyboard.press('Escape');
  await screen.getByRole('button', 'رجوع للمنتجات').tap();
  await expect(screen.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible();
  await settle(browser);
  await browser.setViewport(phone);
  await app.open(PH + '/?prototype=qr-phone-scanner&lang=ar&theme=light');
  await screen.getByRole('button', /^QR-DA-/).first().tap();
  await expect(screen.getByText('شاشة البيع الحضوري غير جاهزة')).toBeVisible();
  await shot(ctx, 'fix-not-ready-ar-light--ref');

  await browser.setViewport(desktop);
  const main = await openApp(ctx, 'ar', 'light', { ar: 'بيع حضوري', en: 'Point of Sale' });
  await expect(main.getByRole('button', 'رجوع للمنتجات')).toBeVisible();
  await expect(main.getByRole('list', 'نتائج البحث عن المنتجات').getByRole('listitem').first()).toBeVisible();
  await shot(ctx, 'fix-pos-ar-light--app');
  await browser.setViewport(phone);
  await expect(main.getByRole('button', 'ربط الهاتف كقارئ')).toBeVisible();
  await shot(ctx, 'fix-pos-ar-light-phone--app');
  await browser.setViewport(desktop);
  let expire = true;
  await browser.route('**/api/store-manager/pos/pairing-codes', async (route) => {
    if (!expire) return route.continue();
    expire = false;
    // A non-redeemable stand-in QR keeps pairing secrets out of the committed image.
    await route.fulfill({ status: 201, json: { id: 0, expires_in: 2, code: 'expired-display-only'.padEnd(64, '0') } });
  });
  await main.getByRole('button', 'ربط الهاتف كقارئ').tap();
  await expect(screen.getByText('انتهت الصلاحية')).toBeVisible({ timeout: 10_000 });
  await shot(ctx, 'fix-expired-ar-light--app');
  await browser.keyboard.press('Escape');
  await browser.setViewport(phone);
  await app.open('/store/phone-scanner');
  await expect(screen.getByRole('button', 'فتح رمز الاقتران على اللابتوب')).toBeVisible();
  await shot(ctx, 'fix-unpaired-ar-light--app');
  const issued = browser.waitForResponse('**/api/store-manager/pos/pairing-codes');
  await screen.getByRole('button', 'فتح رمز الاقتران على اللابتوب').tap();
  const { code } = await (await issued).json();
  const paired = await fetch(new URL('/api/pos/phone-pairings', app.baseUrl), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, label: 'هاتف أحمد' }),
  });
  expect(paired.status).toBe(201);
  const { token } = await paired.json();
  await browser.keyboard.press('Escape');
  await main.getByRole('button', 'رجوع للمنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible();
  await expect.poll(async () => (await (await fetch(new URL('/api/pos/phone', app.baseUrl), {
    headers: { authorization: 'Bearer ' + token },
  })).json()).ready, { timeout: 15_000 }).toBe(false);
  await browser.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const { generateQrCodeImage } = await import('/store/src/utils/qrCodeImage.js');
      const image = new Image();
      image.src = (await generateQrCodeImage('QR-DA-001')).dataUrl;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      const draw = () => {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, 640, 480);
        ctx.drawImage(image, 140, 60);
        requestAnimationFrame(draw);
      };
      draw();
      return canvas.captureStream(20);
    };
  });
  await browser.evaluate((value) => localStorage.setItem('damascene-phone-scanner-token', value), token);
  await browser.clearCookies();
  const scan = browser.waitForResponse('**/api/pos/phone/scans');
  await app.open('/store/phone-scanner');
  expect((await scan).status).toBe(409);
  await expect(screen.getByText('شاشة البيع الحضوري غير جاهزة')).toBeVisible();
  await expect(screen.getByRole('list', 'آخر المسوحات من هذا الهاتف')).toBeVisible();
  await shot(ctx, 'fix-not-ready-ar-light--app');
});

test('capture #160 applied invoice coupon', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const ctx = { app, browser, screen };
  await browser.setViewport({ width: 1440, height: 1100 });
  await openPrototype(ctx, PH + '/?prototype=qr-phone-pairing', 'ar', 'light');
  await screen.getByRole('article').getByRole('button', /^إضافة /).first().tap();
  await screen.getByLabel('رمز الكوبون').fill('REL20');
  await screen.getByRole('button', 'تطبيق الكوبون').tap();
  await expect(screen.getByRole('button', 'إزالة الكوبون')).toBeVisible();
  await shot(ctx, 'fix-coupon-ar-light--ref');

  const main = await openApp(ctx, 'ar', 'light', { ar: 'بيع حضوري', en: 'Point of Sale' });
  await main.getByRole('button', 'إضافة Mosaic Mirror').tap();
  await main.getByLabel('رمز الكوبون').fill('WELCOME10');
  await main.getByRole('button', 'تطبيق الكوبون').tap();
  await expect(main.getByRole('region', 'إجمالي الفاتورة')).toContainText('85.5 $');
  await shot(ctx, 'fix-coupon-ar-light--app');
});
