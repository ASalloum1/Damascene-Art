import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179: a staff screen says what is wrong when a list fails.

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
