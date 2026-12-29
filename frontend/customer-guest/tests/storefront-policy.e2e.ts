import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { STORE_CONTACT } from '../src/lib/contact';

const { email, phone, whatsapp, instagram } = STORE_CONTACT;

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
    // What leaves the store and what does not (the owner's text, #402).
    await expect.soft(main).toContainText(ar ? 'لا نبيع بياناتك' : 'We do not sell your data');
    await expect.soft(main).toContainText(ar
      ? /بالذكاء الاصطناعي لدى شركات أخرى.*ما تكتبه للمساعد، وصورة غرفتك.*ونص تقييمك/s
      : /artificial intelligence run by other companies.*what you write to the assistant, the photo of your room.*the text of your review/s);
    await expect.soft(main).toContainText(ar ? /صور صندوقك.*على خادمنا ولا نرسلها إلى أي شركة/s : /photos of your box.*our own server and go to no other company/s);
    await expect.soft(main).not.toContainText(/لا نشارك معلوماتك|do not share your information/);
    await expect.soft(main).toContainText(ar ? 'نستخدم الكوكيز لتحسين تجربة التصفح وتذكر تفضيلاتك' : 'cookies to improve your browsing experience and remember your preferences');
    await expect.soft(main).not.toContainText(/معلومات الدفع|بياناتك المالية|payment information|financial data|—/i);
    await footer.getByRole('link', ar ? 'من نحن' : 'About us').tap();
    await expect(browser).toHaveURL('/about');
    await expect(main.getByRole('heading', ar ? /^نفسح المكان/ : /^We make room/, { level: 1 })).toBeVisible();
    await expect(main).toContainText(ar ? /خارج سوريا.*بعد موافقتك/s : /outside Syria.*after you agree/si);
    await expect(main).not.toContainText(/أي وجهة عالمية|worldwide|any destination|—/i);
  });

  test(`the footer calls, writes and opens pages through real links in ${language}`, async ({ app, browser, screen }) => {
    await app.open('/');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/faq');
    const footer = screen.getByRole('contentinfo');
    for (const [name, href] of [
      [email.text, email.href],
      [`${ar ? 'هاتف' : 'Phone'}: ${phone.text}`, phone.href],
      [`${ar ? 'واتساب' : 'WhatsApp'}: ${whatsapp.text}`, whatsapp.href],
      [`${ar ? 'انستغرام' : 'Instagram'}: ${instagram.text}`, instagram.href],
      [ar ? 'فروعنا' : 'Our branches', '/branches'],
      [ar ? 'اكتب لنا رسالة' : 'Write to us', '/contact'],
    ]) await expect(footer.getByRole('link', name)).toHaveAttribute('href', href);
    await expect(footer).toContainText(ar ? 'Damascene Art، جميع الحقوق محفوظة' : 'Damascene Art, all rights reserved');
    await expect(footer).not.toContainText(/XXX|الفن الدمشقي/);
    // A finger gets the whole gap between two links, not only the letters.
    expect(await browser.evaluate(() => [...document.querySelectorAll('footer a')]
      .map((link) => link.getBoundingClientRect().height).filter((height, _, all) => all.length < 10 || height < 24))).toEqual([]);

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
    // An answer is read after its question was pressed, and one question is open at a time.
    const asked = async (question: string) => {
      const button = main.getByRole('button', question), answer = browser.locator(`main #${await button.getAttribute('aria-controls')}`);
      if (await button.getAttribute('aria-expanded') !== 'true') await button.tap();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await expect(answer).toBeVisible();
      await expect(main.getByRole('button', { expanded: true })).toHaveCount(1);
      return answer;
    };
    for (const [question, says] of ar ? [
      ['هل يمكنني الطلب من خارج سوريا؟', /يتواصل معك الفريق.*طريقة الشحن وتكلفتها ووسيلة الدفع.*بعد موافقتك/s],
      ['هل أستطيع أن أرى المنتج في بيتي قبل الشراء؟', /«شاهده في غرفتك».*صورة تقريبية.*تسجيل الدخول/s],
      ['كيف يتم الشحن داخل سوريا؟', 'منفصلة عن ثمن المنتجات'],
      ['هل أختار طريقة التغليف؟', 'لا توجد خيارات أو رسوم للتغليف'],
      ['كيف أطلب منتجاً بمواصفاتي أو أقدّم طلب جملة؟', 'السعر والإلغاء والإرجاع'],
      ['هل يمكنني إرجاع طلب من الموقع داخل سوريا؟', /3 أيام.*أي فرع.*نقداً.*لا يوجد استبدال مباشر/s],
    ] as const : [
      ['Can I order from outside Syria?', /team contacts you.*shipping method, cost and payment method.*after you agree/s],
      ['Can I see the product in my home before I buy it?', /“See it in your room”.*approximate picture.*sign in first/s],
      ['How does shipping work inside Syria?', 'separately from the product price'],
      ['Can I choose the packaging?', 'no packaging options or fees'],
      ['How do I arrange a custom or wholesale order?', 'price, cancellation and returns'],
      ['Can I return an online order inside Syria?', /3 days.*any branch.*in cash.*no direct exchange/s],
    ] as const) await expect(await asked(question)).toContainText(says);
    // Read whole, the closed answers too.
    expect(await browser.evaluate(() => document.querySelector('main')!.textContent)).not.toMatch(/14|3\s*[-–]\s*20|worldwide|كل دول العالم|قطع|—/i);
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
