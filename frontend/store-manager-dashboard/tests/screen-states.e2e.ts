import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from './support/staffSignIn';

// #179: a staff screen says what is wrong when a list fails, what a search did not find, and
// names nobody before it knows who signed in.

const unavailable = (route) => route.fulfill({ status: 503, json: {} });

async function setLanguage(app, browser, language: 'ar' | 'en') {
  await app.open('/store/profile');
  await browser.evaluate((value: string) => localStorage.setItem('damascene.auth.staff.language.v1', value), language);
}

/** The products fail, the page keeps its own content under the failure, and the retry brings them. */
async function expectProductFailure({ app, browser, screen }, { endpoint, address, title, retry, content }) {
  await browser.route(endpoint, unavailable);
  await app.open(address);
  const main = screen.getByRole('main');
  const failure = main.getByRole('alert').filter({ hasText: title });
  await expect(failure).toBeVisible({ timeout: 15_000 });
  await expect(content(main)).toBeVisible();
  await browser.unroute(endpoint);
  await failure.getByRole('button', retry).tap();
  await expect(failure).toHaveCount(0);
  await expect(content(main)).toBeVisible();
}

test('the online orders and returns say that the products did not load, and retry', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const endpoint = '**/api/online-manager/products';
  const arabic = { endpoint, title: 'تعذّر تحميل المنتجات', retry: 'إعادة المحاولة' };
  await expectProductFailure({ app, browser, screen }, {
    ...arabic, address: '/store/orders', content: (main) => main.getByRole('table'),
  });
  await expectProductFailure({ app, browser, screen }, {
    ...arabic, address: '/store/orders?tab=returns&section=totals', content: (main) => main.getByRole('heading', 'مستحقات الإرجاع حسب الفرع'),
  });
});

test('the branch tasks and returns say that the products did not load, and retry', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const endpoint = '**/api/store-manager/products';
  await expectProductFailure({ app, browser, screen }, {
    endpoint, address: '/store/returns', title: 'تعذّر تحميل المنتجات', retry: 'إعادة المحاولة',
    content: (main) => main.getByRole('heading').first(),
  });
  await setLanguage(app, browser, 'en');
  try {
    await expectProductFailure({ app, browser, screen }, {
      endpoint, address: '/store/fulfillment-tasks', title: 'Could not load the products', retry: 'Try again',
      content: (main) => main.getByRole('searchbox', 'Search', { exact: true }),
    });
  } finally {
    await setLanguage(app, browser, 'ar');
  }
});

test('a search that finds nothing says so in the three message lists', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const missing = 'zzz-no-such-text';
  // One conversation of the reader's own, so the only group the search leaves is theirs.
  await app.open('/store/messages?tab=support');
  const customers = (await browserApi(browser, '/api/staff/support-conversations/customers')).payload.data.customers;
  const subject = 'متابعة طلب التغليف 179';
  const started = await browserApi(browser, '/api/staff/support-conversations', 'POST', {
    customer_user_id: customers[0].id, subject, body: 'نتابع معك طلب التغليف.',
  });
  expect(started.status).toBe(201);

  const lists = [
    { address: '/store/messages?tab=support', ar: ['بحث في دعم العملاء', 'لا توجد محادثات مطابقة للبحث', 'لا توجد محادثات دعم'], en: ['Search support threads', 'No conversations match your search', 'No support conversations'] },
    { address: '/store/messages?tab=internal', ar: ['بحث في المحادثات الداخلية', 'لا توجد محادثات مطابقة للبحث', 'لا توجد محادثات داخلية بعد'], en: ['Search internal conversations', 'No conversations match your search', 'No internal conversations yet'] },
    { address: '/store/messages?tab=internal&section=fulfillment', ar: ['بحث في مهام التجهيز', 'لا توجد مهام مطابقة للبحث', 'لا توجد رسائل مهام تجهيز'], en: ['Search fulfillment tasks', 'No tasks match your search', 'No fulfillment task messages'] },
  ];
  try {
    for (const language of ['ar', 'en'] as const) {
      await setLanguage(app, browser, language);
      for (const list of lists) {
        const [label, nothingFound, nothingYet] = list[language];
        await app.open(list.address);
        await main.getByLabel(label).fill(missing);
        await expect(main.getByRole('status').filter({ hasText: nothingFound })).toBeVisible({ timeout: 15_000 });
        await expect(main.getByText(nothingYet)).toHaveCount(0);
      }
    }
  } finally {
    await setLanguage(app, browser, 'ar');
  }

  await app.open('/store/messages?tab=support');
  await main.getByLabel('بحث في دعم العملاء').fill(subject);
  await expect(main.getByRole('button').filter({ hasText: subject })).toBeVisible();
  await expect(main.getByText('لا شيء ينتظر الاستلام.')).toHaveCount(0);
});

test('an online manager is never called a branch manager while the profile loads or fails', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const endpoint = '**/api/online-manager/profile';
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await browser.route(endpoint, async (route) => {
    await held;
    await unavailable(route);
  });
  const shown = () => browser.evaluate(() => `${document.title}\n${document.body.innerText}`);
  await app.open('/store/');
  await expect(screen.getByRole('status').filter({ hasText: 'جارٍ تحميل لوحة' })).toBeVisible({ timeout: 15_000 });
  expect.soft(await browser.evaluate(() => document.title)).toBe('Damascene Art');
  expect.soft(await shown()).not.toContain('مدير المتجر');

  release();
  await expect(screen.getByRole('alert')).toContainText('تعذّر تحميل بيانات');
  expect.soft(await shown()).not.toContain('مدير المتجر');

  await browser.unroute(endpoint);
  await screen.getByRole('button', 'إعادة المحاولة').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  expect(await browser.evaluate(() => document.title)).toBe('الرئيسية | لوحة الأونلاين — Damascene Art');
});
