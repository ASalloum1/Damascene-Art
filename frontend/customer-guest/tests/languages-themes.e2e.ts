import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Locator, Screen } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { lookIn } from './support/header.ts';
import { pageLook, problemsAtBothSizes } from './support/looks.ts';
import { pastOrder, receipt, signInToOrders } from './support/orders.ts';
import { still } from './support/still.ts';

// #201: every storefront page reads in both languages, both themes and on a phone. Each page
// opens at its own address, its title proves that it arrived, and it names itself in the browser's tab.
type Words = { ar: string | RegExp; en: string | RegExp };
/** `tab`: the name in the browser's tab, where the page has another one there. */
type Page = readonly [address: string, title: Words, tab?: { ar: string; en: string }];
const HOME = { ar: 'المتجر كلّه في مرآة', en: 'The whole shop in one mirror' };
const VISITOR_PAGES: Page[] = [
  ['/', HOME],
  ['/shop', { ar: 'المتجر', en: 'The shop' }],
  ['/categories', { ar: 'ماذا نبيع؟', en: 'What do we sell?' }, { ar: 'التصنيفات', en: 'Categories' }],
  ['/categories/1', { ar: /\S/, en: /\S/ }],
  ['/search?q=Copper%20Tray', { ar: 'عمّ تبحث؟', en: 'What are you looking for?' }, { ar: 'البحث في المتجر', en: 'Search the store' }],
  ['/products/3', { ar: 'Copper Tray', en: 'Copper Tray' }],
  ['/about', { ar: /^نفسح المكان/, en: /^We make room/ }, { ar: 'من نحن', en: 'About us' }],
  ['/faq', { ar: 'الأسئلة الشائعة', en: 'Frequently asked questions' }, { ar: 'الأسئلة الشائعة', en: 'FAQ' }],
  ['/privacy', { ar: 'سياسة الخصوصية والشروط', en: 'Privacy Policy and Terms' }, { ar: 'الخصوصية', en: 'Privacy Policy' }],
  ['/return-policy', { ar: 'سياسة الإرجاع', en: 'Return Policy' }],
  ['/branches', { ar: 'فروعنا', en: 'Our branches' }],
  ['/contact', { ar: 'تواصل معنا', en: 'Contact us' }],
  ['/visual-search', { ar: 'ابحث بصورة', en: 'Search with a photo' }],
  ['/cart', { ar: 'سلتك', en: 'Your cart' }],
  ['/login', { ar: 'تسجيل الدخول', en: 'Sign in' }],
  ['/register', { ar: 'إنشاء حساب جديد', en: 'Create an account' }],
  ['/check-email', { ar: 'افتح بريدك الإلكتروني', en: 'Check your email' }],
  ['/activate', { ar: 'هذا الرابط لا يعمل', en: 'This link does not work' }, { ar: 'تفعيل الحساب', en: 'Activate your account' }],
  ['/forgot-password', { ar: 'نسيت كلمة المرور؟', en: 'Forgot your password?' }, { ar: 'نسيت كلمة المرور', en: 'Forgot password' }],
  ['/reset-password', { ar: 'هذا الرابط لم يعد يعمل', en: 'This link no longer works' }, { ar: 'كلمة مرور جديدة', en: 'New password' }],
  ['/confirm-email', { ar: 'هذا الرابط لا يعمل', en: 'This link does not work' }, { ar: 'تأكيد البريد الجديد', en: 'Confirm your new email' }],
  ['/staff/login', { ar: 'دخول المدراء', en: 'Staff sign in' }],
  ['/no-such-page', { ar: 'لا توجد صفحة هنا', en: 'No page here' }, { ar: 'الصفحة غير موجودة (404)', en: 'Page Not Found (404)' }],
];
const CUSTOMER_PAGES: Page[] = [
  ['/account', { ar: /^أهلاً، /, en: /^Hello, / }, { ar: 'حسابي', en: 'My account' }],
  ['/addresses', { ar: 'عناويني', en: 'My addresses' }],
  ['/orders', { ar: /\S/, en: /\S/ }, { ar: 'طلباتي', en: 'My Orders' }],
  ['/reviews', { ar: 'تقييماتي', en: 'My reviews' }],
  ['/wishlist', { ar: 'المفضلة', en: 'Wishlist' }],
  ['/cart', { ar: 'سلتك', en: 'Your cart' }, { ar: 'السلة', en: 'Cart' }],
  ['/checkout', { ar: 'إتمام الطلب', en: 'Checkout' }],
  ['/confirmation', { ar: 'لا يوجد طلب لعرضه', en: 'No order to display' }, { ar: 'تأكيد الطلب', en: 'Order Confirmation' }],
  ['/custom-order', { ar: 'ماذا تريد أن تطلب؟', en: 'What would you like to request?' }, { ar: 'طلب مخصص', en: 'Custom order' }],
  ['/repair', { ar: 'رمّم صندوقك', en: 'Repair your box' }],
  ['/contact', { ar: 'تواصل معنا', en: 'Contact us' }],
  ['/scene-editor', { ar: /^كيف يبدو/, en: /^How would/ }, { ar: 'المنتج في غرفتك', en: 'In your room' }],
];
const DESKTOP = { width: 1280, height: 900 };

function savePreferences(browser: Browser, language: 'ar' | 'en', theme: 'light' | 'dark' | 'system') {
  return browser.evaluate(([lang, mode]) => {
    for (const scope of ['customer', 'staff']) {
      localStorage.setItem(`damascene.auth.${scope}.language.v1`, lang);
      localStorage.setItem(`damascene.auth.${scope}.theme.v1`, mode);
    }
  }, [language, theme]);
}

async function expectPagesToRead({ app, browser, screen }: { app: App; browser: Browser; screen: Screen }, pages: Page[], language: 'ar' | 'en', theme: 'light' | 'dark') {
  const problems: string[] = [];
  for (const [address, title, tab] of pages) {
    await browser.setViewport(DESKTOP);
    await app.open(address);
    await expect(screen.getByRole('main').getByRole('heading', title[language], { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect(browser.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 }); // what loads after the title is measured too
    problems.push(...await problemsAtBothSizes(browser, address, language, theme, address.split('?')[0]));
    const name = (tab ?? title)[language];
    if (name === HOME[language]) await expect(browser).toHaveTitle('Damascene Art');
    else if (address === '/staff/login') await expect(browser).toHaveTitle(/^(دخول المدراء \| بوابة المدراء|Staff sign in \| Staff Portal): Damascene Art$/);
    else await expect(browser).toHaveTitle(typeof name === 'string' ? `${name} | Damascene Art` : /^\S.+ \| Damascene Art$/);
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

test('controls on paper and dark bands stay legible under the pointer in both themes', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  await browser.setViewport(DESKTOP);
  await signInToOrders(app, screen, 'returnWindow');
  await pastOrder(screen, 'Wall Hanging').getByRole('link').tap();
  await expect(receipt(screen)).toContainText('Wall Hanging');
  const order = await browser.evaluate(() => location.pathname);
  for (const theme of ['dark', 'light'] as const) {
    await savePreferences(browser, 'ar', theme);
    async function check(control: Locator) {
      await expect(control).toBeVisible();
      await expect(browser.locator('html')).toHaveAttribute('data-theme', theme);
      await browser.mouse.move(0, 0);
      await still(browser);
      expect.soft((await pageLook(browser)).lowContrast, `${theme} at rest`).toEqual([]);
      await control.hover();
      await still(browser);
      expect.soft((await pageLook(browser)).lowContrast, `${theme} under the pointer`).toEqual([]);
    }

    await app.open(order);
    await check(receipt(screen).getByRole('button', 'أرسل الفاتورة إلى بريدي'));
    if (theme === 'dark') await app.screenshot('order-hover');
    await app.open('/addresses');
    await screen.getByRole('main').getByRole('button', 'إضافة عنوان').tap();
    await check(browser.locator('.ad-paper .country'));
    await app.open('/about');
    await check(screen.getByRole('link', 'شاهد الفروع ومواعيدها'));
    await check(browser.locator('.ab-go').getByRole('button', 'حرّك الفازة'));
  }
});

test('the storefront follows the device theme until the customer chooses one', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/faq');
  await savePreferences(browser, 'en', 'system');
  await app.open('/login');
  expect((await pageLook(browser)).brightness).toBeLessThan(0.05);
  // The open page changes with the device.
  await browser.emulateMedia({ colorScheme: 'light' });
  expect((await pageLook(browser)).brightness).toBeGreaterThan(0.7);
  // Once chosen, the theme stays whatever the device says.
  await lookIn(screen, 'dark');
  await browser.emulateMedia({ colorScheme: 'dark' });
  await browser.emulateMedia({ colorScheme: 'light' });
  expect((await pageLook(browser)).brightness).toBeLessThan(0.05);
});
