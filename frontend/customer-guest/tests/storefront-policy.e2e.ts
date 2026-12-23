import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

for (const language of ['ar', 'en'] as const) {
  const ar = language === 'ar';
  const policy = ar ? 'سياسة الإرجاع' : 'Return Policy';

  test(`footer visitors see accurate privacy and international shipping information in ${language}`, async ({ app, browser, screen }) => {
    await app.open('/');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/return-policy');
    const footer = screen.getByRole('contentinfo');
    const main = screen.getByRole('main');
    await footer.getByRole('link', ar ? 'الخصوصية' : 'Privacy Policy').tap();
    await expect(browser).toHaveURL('/privacy');
    await expect(main.getByRole('heading', /سياسة الخصوصية|Privacy Policy/)).toBeVisible();
    await expect.soft(main).toContainText(ar ? 'رقم الهاتف' : 'phone number');
    await expect.soft(main).toContainText(ar ? 'والرقم الذي يميّز به حسابك' : 'the number that Google gives your account');
    await expect.soft(main).toContainText(ar ? 'لا نشارك معلوماتك مع أطراف ثالثة' : 'do not share your information with third parties');
    await expect.soft(main).toContainText(ar ? 'نستخدم الكوكيز لتحسين تجربة التصفح وتذكر تفضيلاتك' : 'cookies to improve your browsing experience and remember your preferences');
    await expect.soft(main).not.toContainText(/معلومات الدفع|بياناتك المالية|payment information|financial data|—/i);
    await footer.getByRole('link', ar ? 'من نحن' : 'About Us').tap();
    await expect(browser).toHaveURL('/about');
    await expect(main.getByRole('heading', ar ? 'رحلتنا' : 'Our story')).toBeVisible();
    await expect(main).toContainText(ar ? /خارج سوريا.*بعد موافقتك/s : /outside Syria.*after you agree/s);
    await expect(main).not.toContainText(/أي وجهة عالمية|worldwide|any destination|—/i);
  });

  test(`the footer calls, writes and opens pages through real links in ${language}`, async ({ app, browser, screen }) => {
    await app.open('/');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/faq');
    const footer = screen.getByRole('contentinfo');
    for (const [name, href] of [
      ['info.damasceneart@gmail.com', 'mailto:info.damasceneart@gmail.com'],
      [ar ? 'هاتف: +963 11 224 2521' : 'Phone: +963 11 224 2521', 'tel:+963112242521'],
      [ar ? 'واتساب: +963 937 257 257' : 'WhatsApp: +963 937 257 257', 'https://wa.me/963937257257'],
      [ar ? 'فروعنا' : 'Our branches', '/branches'],
      [ar ? 'تواصل معنا' : 'Contact us', '/contact'],
    ]) await expect(footer.getByRole('link', name)).toHaveAttribute('href', href);
    await expect(footer).toContainText(ar ? 'Damascene Art، جميع الحقوق محفوظة' : 'Damascene Art, all rights reserved');
    await expect(footer).not.toContainText(/XXX|الفن الدمشقي/);
    // A finger gets the whole gap between two links, not only the letters.
    expect(await browser.evaluate(() => [...document.querySelectorAll('footer[role="contentinfo"] a')]
      .every((link) => link.getBoundingClientRect().height >= 24))).toBe(true);

    // The page before stays open, as with any in-app link.
    await browser.evaluate(() => { document.documentElement.dataset.opened = 'once'; });
    await footer.getByRole('link', ar ? 'فروعنا' : 'Our branches').tap();
    await expect(browser).toHaveURL('/branches');
    expect(await browser.evaluate(() => document.documentElement.dataset.opened)).toBe('once');
    for (const path of ['/faq', '/privacy', '/return-policy', '/no-such-page']) {
      await app.open(path);
      await expect(screen.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);
    }
  });

  test(`the FAQ explains shipping and links to the return conditions in ${language}`, async ({ app, browser, screen }) => {
    await app.open('/');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/about');
    await screen.getByRole('contentinfo').getByRole('link', ar ? 'الأسئلة الشائعة' : 'FAQ').tap();
    await expect(browser).toHaveURL('/faq');
    const main = screen.getByRole('main');
    await expect(main.getByRole('heading', ar ? 'الأسئلة الشائعة' : 'Frequently asked questions')).toBeVisible();
    await expect(main).toContainText(ar
      ? /خارج سوريا.*يتواصل معك الفريق.*طريقة الشحن وتكلفتها ووسيلة الدفع.*بعد موافقتك/s
      : /outside Syria.*team contacts you.*shipping method, cost and payment method.*after you agree/s);
    await expect(main).toContainText(ar ? 'منفصلة عن ثمن المنتجات' : 'separately from the product price');
    await expect(main).toContainText(ar ? 'لا توجد خيارات أو رسوم للتغليف' : 'no packaging options or fees');
    await expect(main).toContainText(ar ? /3 أيام.*أي فرع.*نقداً/s : /3 days.*any branch.*in cash/s);
    await expect(main).toContainText(ar ? 'لا يوجد استبدال مباشر' : 'no direct exchange');
    await expect(main).toContainText(ar ? 'السعر والإلغاء والإرجاع' : 'price, cancellation and returns');
    await expect(main).not.toContainText(/14|3\s*[-–]\s*20|worldwide|كل دول العالم|قطع|—/i);
    await main.getByRole('link', policy).tap();
    await expect(browser).toHaveURL('/return-policy');
    await expect(main.getByRole('heading', policy)).toBeVisible();
  });

  test(`a visitor can read the return conditions and contact the team in ${language}`, async ({ app, browser, screen }) => {
    await app.open('/');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/faq');
    await screen.getByRole('contentinfo').getByRole('link', policy).tap();
    await expect(browser).toHaveURL('/return-policy');
    const main = screen.getByRole('main');
    await expect(main.getByRole('heading', policy)).toBeVisible();
    await expect(browser.locator('html')).toHaveAttribute('dir', ar ? 'rtl' : 'ltr');
    for (const condition of ar ? [
      'قبل الشحن', '3 أيام من يوم الاستلام', 'أي فرع', 'غير مستعمل', 'ملحقاته', 'نقداً',
      'لا تُسترد تكلفة الشحن', 'تخفيض المبلغ', 'صوراً', 'مرة واحدة فقط عند إرجاع الطلب كاملاً',
      'بسبب عيب فلا تدفع شيئاً', 'تكلفة الشحن للمندوب فقط', 'اختياري', 'لا يغني عن إحضار المنتج',
      'لا يوجد استبدال مباشر', 'خارج سوريا', 'طريقة رد المبلغ', 'الطلبات المخصصة وطلبات الجملة',
      'السعر والإلغاء والإرجاع',
    ] : [
      'before shipping', '3 days from the day of delivery', 'any branch', 'unused', 'all its parts', 'in cash',
      'Shipping is not refunded', 'reduce the refund', 'photos', 'only once', 'the entire order',
      'defect, you pay nothing', 'pay only the shipping cost to the courier', 'optional', 'bring the product to a branch',
      'no direct exchange', 'Outside Syria', 'refund method', 'Custom and wholesale orders',
      'price, cancellation and returns',
    ]) await expect(main).toContainText(condition);
    await expect(main).not.toContainText(/14|5[-–]10|طريقة الدفع الأصلية|original payment method|قطع|—/i);
    await main.getByRole('link', ar ? 'تواصل معنا' : 'Contact us').tap();
    await expect(browser).toHaveURL('/contact');
  });
}
