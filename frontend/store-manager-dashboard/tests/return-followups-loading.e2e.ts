import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function returnRequestResponse(referenceCode: string) {
  return {
    message: 'Return follow-ups retrieved successfully.',
    data: {
      requests: [{
        id: 9001,
        reference_code: referenceCode,
        status: 'open',
        order: { order_number: 'ORD-20261201-9001' },
        submitted_at: '2026-12-01T12:00:00Z',
        customer: { name: 'Search result customer', phone: '', email: '' },
        items: [],
        total_actual_paid: 0,
        visits: [],
      }],
      open_promises: [],
      total_actual_paid: 0,
      treasury_by_store: [],
    },
  };
}

test('online manager keeps return follow-up results loading while an older search is aborted', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const olderStarted = deferred();
  const currentStarted = deferred();
  const releaseOlder = deferred();
  const releaseCurrent = deferred();
  const endpoint = /\/api\/online-manager\/return-requests/;

  await app.open('/store/');
  await screen.getByRole('navigation', 'القائمة الرئيسية')
    .getByRole('button', 'طلبات الزبائن').tap();
  await screen.getByRole('tab', 'المرتجعات').tap();
  await expect(main.getByRole('heading', 'متابعة الإرجاع والمستحقات', { level: 1 })).toBeVisible();
  await expect(main.getByText('جارٍ تحميل المتابعات...')).toHaveCount(0);

  await browser.route(endpoint, async (route) => {
    const url = new URL(route.request.url);
    const query = url.searchParams.get('q');

    if (route.request.method === 'GET' && query === 'older') {
      olderStarted.resolve();
      await releaseOlder.promise;
      try {
        await route.fulfill({ status: 200, json: returnRequestResponse('RET-OLDER') });
      } catch {
        // The page aborts this deliberately delayed response when the next search starts.
      }
      return;
    }

    if (route.request.method === 'GET' && query === 'current') {
      currentStarted.resolve();
      await releaseCurrent.promise;
      await route.fulfill({ status: 200, json: returnRequestResponse('RET-CURRENT') });
      return;
    }

    await route.continue();
  });

  try {
    const search = main.getByLabel('بحث عن طلب إرجاع');
    await search.fill('older');
    await main.getByRole('button', 'بحث').tap();
    await olderStarted.promise;

    await search.fill('current');
    await main.getByRole('button', 'بحث').tap();
    await currentStarted.promise;
    await expect(main.getByText('جارٍ تحميل المتابعات...')).toBeVisible();

    releaseCurrent.resolve();
    await expect(main.getByText('RET-CURRENT')).toBeVisible();
    await expect(main.getByText('جارٍ تحميل المتابعات...')).toHaveCount(0);
  } finally {
    releaseOlder.resolve();
    releaseCurrent.resolve();
    await browser.unroute(endpoint);
  }
});
