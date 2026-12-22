import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, switchStaff } from './support/staffSignIn';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';

test('daily intake counts outside additions separately from a counted transfer receipt', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/daily-log');
  const main = screen.getByRole('main');
  const table = main.getByRole('table', 'توريد المخزون');
  const products = await browserApi(browser, '/api/store-manager/products');
  expect(products.status).toBe(200);
  const product = products.payload.data.products.find((item) => item.name === 'Copper Tray');
  const mirror = products.payload.data.products.find((item) => item.name === 'Mosaic Mirror');
  expect(product).toBeTruthy();
  expect(mirror).toBeTruthy();
  const submitted = await browserApi(browser, '/api/store-manager/product-requests', 'POST', { type: 'addition', product_id: product.id, quantity: 3 });
  expect(submitted.status).toBe(201);
  const intake = submitted.payload.data.request;
  const refill = await browserApi(browser, '/api/store-manager/product-requests', 'POST', {
    type: 'restock', items: [{ product_id: mirror.id, quantity: 10 }],
  });
  expect(refill.status).toBe(201);
  const line = refill.payload.data.request.lines[0];

  await switchStaff({ app, browser, screen }, credentials.user('admin'));
  const reviewed = await browserApi(browser, `/api/admin/product-requests/${intake.id}/review`, 'POST', { decision: 'approve' });
  expect(reviewed.status).toBe(200);
  expect(reviewed.payload.data.request.status).toBe('approved');

  const sites = await browserApi(browser, '/api/admin/daily-log');
  expect(sites.status).toBe(200);
  const warehouse = sites.payload.data.stores.find((store) => store.system_key === 'central-warehouse');
  const delivery = { store_id: warehouse.id, product_id: mirror.id, quantity: 10 };
  const direct = await browserApi(browser, '/api/admin/product-requests/direct-add', 'POST', delivery);
  expect(direct.status).toBe(201);
  const warehouseRef = direct.payload.data.request.number;
  await app.open('/admin/daily-log?section=intake');
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByRole('row').filter({ hasText: intake.number })).toContainText('Damascene Art Downtown');
  await expect(table.getByRole('row').filter({ hasText: warehouseRef })).toContainText('المستودع المركزي');
  await expect(main.getByText('المجموع 13 قطعة')).toBeVisible();
  const search = main.getByRole('searchbox');
  await search.fill('copper');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText(intake.number);
  await expect(main.getByText('المجموع 3 قطعة')).toBeVisible();
  await search.fill(warehouseRef);
  await expect(table).toContainText('Mosaic Mirror');
  await expect(main.getByText('المجموع 10 قطعة')).toBeVisible();
  await main.getByRole('button', 'ملخّص القسم').tap();
  const summary = screen.getByRole('dialog', 'توريد المخزون');
  await expect(summary).toContainText('المجموع 13 قطعة');
  await expect(summary).toContainText('توريد مخزون 13 قطعة');
  await summary.getByRole('button', 'إغلاق').tap();
  await expect(search).toHaveValue(warehouseRef);
  await main.getByLabel('الموقع').selectOption('المستودع المركزي');
  await expect(search).toHaveValue('');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText(warehouseRef);
  await expect(table.getByRole('columnheader', 'الموقع')).toHaveCount(0);

  const shipment = await browserApi(browser, `/api/admin/product-requests/restock/${line.id}/allocations`, 'POST', {
    source_store_id: warehouse.id, quantity: 10, idempotency_key: 'intake-refill',
  });
  expect(shipment.status).toBe(201);
  const transferId = shipment.payload.data.allocation.transfer.id;
  const shipped = await browserApi(browser, `/api/admin/transfers/${transferId}/ship`, 'POST', { idempotency_key: 'intake-ship' });
  expect(shipped.status).toBe(200);
  await switchStaff({ app, browser, screen }, credentials.user('manager'));
  const receipt = await browserApi(browser, `/api/store-manager/transfers/${transferId}/receipt`, 'POST', {
    quantity: 4, idempotency_key: 'intake-receipt',
  });
  expect(receipt.status).toBe(200);
  const dailyLog = browser.waitForResponse(/\/api\/store-manager\/daily-log/);
  await app.open('/store/daily-log');
  const log = (await (await dailyLog).json()).data;
  expect(log.timezone).toBe('Asia/Damascus');
  expect(log.movements.filter((item) => item.type === 'transfer_in').map((item) => item.quantity_delta)).toEqual([4]);
  const additions = log.movements.filter((item) => item.type === 'stock_intake');
  expect(additions).toHaveLength(1);
  const [movement] = additions;
  expect(movement.reference).toBe(intake.number);
  expect(movement.direction).toBe('in');
  expect(movement.quantity_delta).toBe(3);
  expect(movement.product_id).toBe(product.id);
  expect(movement.store_id).toBe(intake.store.id);
  expect(movement.counterparty).toBeUndefined();
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Damascus', hour: '2-digit', minute: '2-digit',
  }).format(new Date(movement.occurred_at));
  await main.getByRole('button', 'توريد المخزون').tap();
  await expect(main.getByLabel('التاريخ')).toHaveValue(log.date);
  await expect(main.getByText('المجموع 3 قطعة')).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2);
  const row = table.getByRole('row').filter({ hasText: intake.number });
  await expect(row.getByRole('cell').first()).toHaveText(time);
  await expect(row.getByRole('cell').nth(1)).toHaveText('Copper Tray');
  await expect(row.getByRole('cell').nth(2)).toHaveText('توريد مخزون');
  await expect(row.getByRole('cell').nth(3)).toHaveText('3');
  await expect(row.getByRole('cell').nth(4)).toHaveText(intake.number);
  await app.screenshot('daily-log-approved-intake');
  await search.fill(intake.number);
  const reference = row.getByRole('button', intake.number);
  await reference.press('Enter');
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  await expect(details).toContainText('Damascene Art Downtown');
  await expect(details).toContainText(log.date.split('-').reverse().join('/'));
  await expect(details).toContainText(`الوقت ${time}`);
  await expect(details).toContainText('Copper Tray');
  await expect(details).toContainText('الكمية 3');
  await expect(details).toContainText(`المنفّذ ${reviewed.payload.data.request.reviewer.name}`);
  await expect(details.getByText('من', { exact: true })).toHaveCount(0);
  // The photo button stays at the start side of the name, the right in Arabic, as in every dialog.
  await popupAtRest(browser);
  const photo = await details.getByRole('button', 'عرض صور المنتج').boundingBox();
  const name = await details.getByText('Copper Tray', { exact: true }).boundingBox();
  expect(photo!.x, JSON.stringify({ photo, name })).toBeGreaterThanOrEqual(name!.x + name!.width);
  await browser.keyboard.press('Escape');
  await expect(reference).toBeFocused();
  await expect(search).toHaveValue(intake.number);

  await switchStaff({ app, browser, screen }, credentials.user('online'));
  const online = await browserApi(browser, '/api/online-manager/product-requests/direct-add', 'POST', {
    product_id: product.id, quantity: 6,
  });
  expect(online.status).toBe(201);
  await app.open(`/store/daily-log?section=intake&store_id=${warehouse.id}`);
  await expect(main.getByText('المتجر الإلكتروني')).toBeVisible();
  await expect(main.getByText('المجموع 6 قطعة')).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText(online.payload.data.request.number);
});
