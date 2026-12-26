import { openFromRail } from './support/staffShell.ts';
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

// Reads the totals section by its labels, so a column move does not change what is compared.
function readTotals(branch: string) {
  const amount = (text: string | null | undefined) => Number((text ?? '').replace(/[^0-9.]/g, ''));
  const table = document.querySelector('main table');
  const heads = Array.from(table?.querySelectorAll('thead th') ?? [], (th) => th.textContent?.trim() ?? '');
  const row = Array.from(table?.querySelectorAll('tbody tr') ?? []).find((tr) => tr.textContent?.includes(branch));
  const cell = (head: string) => amount(row?.children[heads.indexOf(head)]?.textContent);
  const card = (label: string) => amount(Array.from(document.querySelectorAll('main dt'))
    .find((name) => name.textContent?.trim() === label)?.nextElementSibling?.textContent);
  return {
    owed: cell('المستحق المتبقي'),
    inTransit: cell('بالطريق'),
    settled: cell('تم تسويته'),
    owedCard: card('إجمالي المستحق المتبقي للفروع'),
    inTransitCard: card('دفعات بالطريق'),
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
  await openFromRail(screen, 'طلبات العملاء');
  await main.getByRole('tab', 'المرتجعات').tap();
  // The online returns tab opens on its return requests, with the courier parcels still listed.
  await expect(main.getByRole('tab', /طلبات الإرجاع/)).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByRole('tab', /طرود المندوب/)).toHaveAttribute('aria-selected', 'false');
  await expect(main.getByRole('tab', 'المرتجعات', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByText('جارٍ تحميل السجل…')).toHaveCount(0);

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
    const search = main.getByRole('searchbox', 'بحث');
    await search.fill('older');
    await main.getByRole('button', 'بحث').tap();
    await olderStarted.promise;

    await search.fill('current');
    await main.getByRole('button', 'بحث').tap();
    await currentStarted.promise;
    await expect(main.getByText('جارٍ تحميل السجل…')).toBeVisible();

    releaseCurrent.resolve();
    await expect(main.getByText('RET-CURRENT')).toBeVisible();
    await expect(main.getByText('جارٍ تحميل السجل…')).toHaveCount(0);
  } finally {
    releaseOlder.resolve();
    releaseCurrent.resolve();
    await browser.unroute(endpoint);
  }
});

test('online returns show branch receivables and retry a payment once using the same operation key', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/orders?tab=returns&section=totals');
  await expect(main.getByRole('heading', 'مستحقات الإرجاع حسب الفرع')).toBeVisible();
  const endpoint = /\/api\/online-manager\/settlements$/;
  const keys: string[] = [];
  await browser.route(endpoint, async (route) => {
    if (route.request.method === 'POST') {
      keys.push(JSON.parse(route.request.postData ?? '{}').idempotency_key);
      if (keys.length === 1) {
        await route.fulfill({ status: 503, json: {} });
        return;
      }
    }
    await route.continue();
  });
  const row = main.getByRole('row').filter({ hasText: 'Damascene Art Downtown' });
  await expect(row.getByRole('rowheader')).toContainText('Damascene Art Downtown');
  await expect(row.getByRole('cell')).toHaveCount(4);
  const before = await browser.evaluate(readTotals, 'Damascene Art Downtown');
  await main.getByRole('button', 'تسديد مستحقات الفروع').tap();
  const popup = screen.getByRole('dialog');
  await expect(popup).toHaveCount(1);
  expect(await browser.evaluate(() => Array.from(
    document.querySelectorAll<HTMLButtonElement>('main [role="dialog"] button'),
    (button) => button.offsetHeight,
  ))).toEqual([36, 40]); // the × and the pay button, by the staff sizes (#404)
  const amount = popup.getByLabel('قيمة الدفعة المدفوعة');
  await amount.fill('25');
  const pay = popup.getByRole('button', 'تأكيد الدفع والإرسال');
  await pay.tap();
  await expect(screen.getByRole('alert')).toBeVisible();
  await expect(amount).toHaveValue('25');
  await pay.tap();
  await expect(popup).toHaveCount(0);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  const totals = () => browser.evaluate(readTotals, 'Damascene Art Downtown');
  await expect.poll(async () => (await totals()).inTransit).toBe(25);
  // A sent payment leaves «المستحق المتبقي» and is counted once, under «بالطريق», until the branch confirms it (#76).
  const after = await totals();
  expect(after).toEqual({
    owed: before.owed - 25,
    inTransit: before.inTransit + 25,
    settled: before.settled,
    owedCard: before.owedCard - 25,
    inTransitCard: before.inTransitCard + 25,
  });
  await app.open('/store/orders?tab=returns&section=totals');
  await expect(row.getByRole('rowheader')).toContainText('Damascene Art Downtown');
  await expect(row.getByRole('cell')).toHaveCount(4);
  await expect.poll(totals).toEqual(after);
  // The popup's owed total is the section's «المستحق المتبقي»; the money in transit stays outside it.
  await main.getByRole('button', 'تسديد مستحقات الفروع').tap();
  const popupTotal = () => browser.evaluate((branch: string) => {
    const name = Array.from(document.querySelectorAll('[role="dialog"] bdi')).find((node) => node.textContent?.trim() === branch);
    const row = name?.closest('strong')?.parentElement?.parentElement;
    return Number(row?.querySelector(':scope > strong')?.textContent?.replace(/[^0-9.]/g, ''));
  }, 'Damascene Art Downtown');
  await expect.poll(popupTotal).toBe(after.owed);
  // Each amount sits in its own left-to-right island, so Arabic text shows "$177", never "177$" (ADR 0037).
  const isolatedAmounts = await browser.evaluate((branch: string) => {
    const name = Array.from(document.querySelectorAll('[role="dialog"] bdi')).find((node) => node.textContent?.trim() === branch);
    const row = name?.closest('strong')?.parentElement?.parentElement;
    return Array.from(row?.querySelectorAll('bdi[dir="ltr"]') ?? [], (node) => node.textContent?.trim() ?? '');
  }, 'Damascene Art Downtown');
  expect(isolatedAmounts).toHaveLength(4);
  for (const amount of isolatedAmounts) expect(amount).toMatch(/^\$[\d,]+(\.\d{2})?$/);
  expect(isolatedAmounts[3]).toBe(`$${after.owed}`);
});

// One table for every staff page (#404): a branch's name starts its line and the amounts share one edge, so they
// compare by eye. It stands in for the centring of 2026-12-18 while the owner looks at the new panels.
// The seed has no shortfall, so the payload gives Downtown one of $20.
test('online returns line up the amounts of the per-branch receivables table', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(/\/api\/online-manager\/settlements$/, async (route) => {
    const upstream = await route.fetch();
    const payload = await upstream.json();
    const branch = (payload?.data?.branches || []).find((item) => item.name === 'Damascene Art Downtown');
    if (branch) branch.shortage_amount = '20.00';
    await route.fulfill({ status: upstream.status, json: payload });
  });
  await app.open('/store/orders?tab=returns&section=totals');
  await expect(main.getByRole('heading', 'مستحقات الإرجاع حسب الفرع')).toBeVisible();
  const alignment = () => browser.evaluate(() => {
    const table = Array.from(document.querySelectorAll('main table'))
      .find((candidate) => candidate.querySelector('thead')?.textContent?.includes('المستحق المتبقي'));
    const align = (node: Element | null | undefined) => (node ? getComputedStyle(node).textAlign : 'missing');
    return {
      headings: Array.from(table?.querySelectorAll('thead th') ?? [], align),
      cells: Array.from(table?.querySelector('tbody tr')?.children ?? [], align),
      shortLine: table?.querySelector('tbody small')?.textContent?.includes('فرق قيد التحقق') ? 'shown' : 'missing',
    };
  });
  const line = ['start', 'right', 'right', 'right', 'right'];
  await expect.poll(alignment).toEqual({ headings: line, cells: line, shortLine: 'shown' });
});
