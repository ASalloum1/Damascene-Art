import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';

test('daily requests count arrivals and open read-only details only at all locations', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const customer = credentials.user('customer');
  const api = await signInCustomer(app.baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const products = (await (await api('/api/customers/products')).json()).data.products;
  const tray = products.find((item: { name: string }) => item.name === 'Copper Tray');
  const send = async (request: object) => {
    const response = await api('/api/customers/special-orders', { method: 'POST', body: JSON.stringify(request) });
    expect(response.status).toBe(201);
    return (await response.json()).data.special_order;
  };
  const custom = await send({
    type: 'custom', budget: 320,
    lines: [
      { product_id: tray.id, quantity: 3, description: 'Engrave jasmine vines' },
      { quantity: 2, description: 'Damask set of coasters' },
    ],
  });
  const wholesale = await send({
    type: 'wholesale', organization: { name: 'Damask Hotel', type: 'hotel' },
    contact: { phone: '+963 944 123 456' }, delivery: { city: 'Damascus' },
    lines: [{ quantity: 40, description: 'Lobby lamps' }],
  });

  await app.open('/daily-log?section=requests');
  const main = screen.getByRole('main');
  const sections = main.getByRole('group', 'قسم السجل اليومي');
  const requests = 'الطلبات المخصصة والجملة';
  const table = main.getByRole('table', requests);
  const search = main.getByRole('searchbox');
  const customRef = table.getByRole('button', { name: `#${custom.id}`, exact: true });
  const wholesaleRef = table.getByRole('button', { name: `#${wholesale.id}`, exact: true });
  await expect(customRef).toBeVisible();
  await expect(wholesaleRef).toBeVisible();
  const arrival = new Date(custom.created_at);
  const site = { timeZone: 'Asia/Damascus' };
  await expect(main.getByLabel('التاريخ')).toHaveValue(arrival.toLocaleDateString('en-CA', site));
  const time = arrival.toLocaleTimeString('en-GB', { ...site, hour: '2-digit', minute: '2-digit' });
  // Other suites and the base seed also submit requests on the current day.
  const customCount = await table.getByRole('row', /طلب مخصص/).count();
  const wholesaleCount = await table.getByRole('row', /طلب جملة/).count();
  await search.fill('Damask');
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(main.getByText('الطلبات المخصصة 1')).toBeVisible();
  await expect(main.getByText('طلبات الجملة 1')).toBeVisible();
  await expect(table.getByRole('row', /Lobby lamps/)).toContainText('40 قطعة');
  const customRow = table.getByRole('row', /Copper Tray/);
  await expect(customRow).toContainText(time);
  await expect(customRow).toContainText('Copper Tray +1 منتج آخر');
  await expect(customRow).not.toContainText('Damask set of coasters');
  await expect(customRow).toContainText('5 قطعة');
  await search.fill('Damask set of coasters');
  await expect(customRef).toBeVisible();
  await expect(wholesaleRef).toHaveCount(0);
  await search.fill('طلب جملة');
  await expect(wholesaleRef).toBeVisible();
  await expect(customRef).toHaveCount(0);
  await search.fill(`#${wholesale.id}`);
  await expect(wholesaleRef).toBeVisible();
  await expect(customRef).toHaveCount(0);
  await search.fill('Copper Tray');
  await expect(customRef).toBeVisible();
  await expect(wholesaleRef).toHaveCount(0);
  await search.fill('Engrave jasmine vines');
  await expect(customRef).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(main.getByText('طلبات الجملة 0')).toBeVisible();
  await main.getByRole('button', 'ملخّص القسم').tap();
  const summary = screen.getByRole('dialog', requests);
  await expect(summary).toContainText(`الطلبات المخصصة ${customCount}`);
  await expect(summary).toContainText(`طلبات الجملة ${wholesaleCount}`);
  await summary.getByRole('button', 'إغلاق').tap();

  await customRef.press('Enter');
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  for (const text of ['الإدارة', 'طلب مخصص', 'جديد', 'Engrave jasmine vines', 'Copper Tray', 'Damask set of coasters']) {
    await expect(details).toContainText(text);
  }
  await expect(details.getByText('3', { exact: true })).toBeVisible();
  await expect(details.getByText('2', { exact: true })).toBeVisible();
  await details.press('Escape');
  await expect(customRef).toBeFocused();
  await expect(search).toHaveValue('Engrave jasmine vines');
  await expect(table.getByRole('row')).toHaveCount(2);
  const saved = await browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/special-requests/${id}`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.request;
  }, custom.id);
  expect(saved.status).toBe('new');
  expect(saved.unread).toBe(true);

  const location = main.getByLabel('الموقع');
  await location.selectOption('Damascene Art Downtown');
  await expect(sections.getByRole('button', requests)).toHaveCount(0);
  await expect(sections.getByRole('button', 'البيع والمرتجعات')).toHaveAttribute('aria-pressed', 'true');
  await expect(browser).toHaveURL(/section=sales/);
  await expect(table).toHaveCount(0);
  await expect(main.getByText(/Damask set|Lobby lamps/)).toHaveCount(0);
  const params = new URL(await browser.url()).searchParams;
  await location.selectOption('كل المواقع');
  await sections.getByRole('button', requests).tap();
  await expect(search).toHaveValue('');
  await expect(customRef).toBeVisible();
  await expect(wholesaleRef).toBeVisible();

  params.set('section', 'requests');
  await app.open(`/daily-log?${params}`);
  await expect(browser).toHaveURL(/section=sales/);
  await expect(sections.getByRole('button', requests)).toHaveCount(0);
  await expect(main.getByText(/Damask set|Lobby lamps/)).toHaveCount(0);
});
