import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { countWords } from '../../shared/countWords.mjs';
import { productCode } from '../../shared/productCode.mjs';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { journey } from './shop.js';

journey('A branch restock keeps the shortage reserved until the admin releases one piece and writes off another', async ({ login, db, check }) => {
  const receiver = await login('manager');
  const sender = await login('manager2');
  const admin = await login('admin');
  const from = 'فرع الصالحية';
  const to = 'فرع الحميدية';
  // Choose stock free of other holds and plans, even when the demo year changes.
  const item = db.prepare(`
    SELECT p.id, p.name, a.store_id AS source, b.store_id AS destination,
           a.quantity AS sentFrom, b.quantity AS sentTo
    FROM products p
    JOIN store_stock_balances a ON a.product_id = p.id
    JOIN store_stock_balances b ON b.product_id = p.id
    WHERE a.store_id = (SELECT id FROM stores WHERE name = ?)
      AND b.store_id = (SELECT id FROM stores WHERE name = ?)
      AND a.quantity >= 3 AND a.reserved_quantity = 0 AND b.reserved_quantity = 0
      AND NOT EXISTS (SELECT 1 FROM stock_transfers t WHERE t.product_id = p.id
                      AND t.from_store_id = a.store_id AND t.status = 'awaiting_sender')
    ORDER BY a.quantity DESC, p.id LIMIT 1
  `).get(from, to) as { id: number, name: string, source: number, destination: number, sentFrom: number, sentTo: number };
  assert.ok(item, 'The demo needs three available pieces at the sending branch');
  const code = productCode(item.id);
  const stock = db.prepare(`SELECT quantity, reserved_quantity, quantity - reserved_quantity AS available
    FROM store_stock_balances WHERE store_id = ? AND product_id = ?`);
  function balances(physical: number, reserved: number, received: number) {
    assert.deepEqual({ ...stock.get(item.source, item.id) },
      { quantity: physical, reserved_quantity: reserved, available: physical - reserved });
    assert.deepEqual({ ...stock.get(item.destination, item.id) },
      { quantity: item.sentTo + received, reserved_quantity: 0, available: item.sentTo + received });
  }

  await receiver.goto('/store/products?tab=inventory');
  await receiver.getByLabel('بحث في أرصدة المنتجات').fill(code);
  await receiver.getByRole('row').filter({ hasText: code }).getByRole('button', { name: 'إضافة للطلب' }).click();
  await receiver.getByRole('button', { name: /^مراجعة وإرسال طلب التعبئة/ }).click();
  const request = receiver.getByRole('dialog', { name: /طلب تعبئة متعدد المنتجات/ });
  await request.getByLabel(`كمية ${item.name}`).fill('3');
  await check(receiver, 'restock-request');
  await request.getByRole('button', { name: 'إرسال إلى مدير المتاجر' }).click();
  await receiver.getByRole('alert').filter({ hasText: 'تم إرسال طلب التعبئة' }).waitFor();
  const line = db.prepare(`SELECT id, restock_request_id, quantity FROM product_requests
    WHERE type = 'restock' AND store_id = ? AND product_id = ? ORDER BY id DESC LIMIT 1`).get(item.destination, item.id)!;
  assert.equal(line.quantity, 3);
  const number = `RR-${String(line.restock_request_id).padStart(6, '0')}`;

  await admin.goto('/admin/products?tab=requests');
  await admin.getByRole('row').filter({ hasText: number }).getByRole('button', { name: /مراجعة الطلب/ }).click();
  const review = admin.getByRole('group', { name: `بند التعبئة: ${item.name}` });
  const comparison = review.getByRole('region', { name: 'مقارنة المواقع' });
  const source = comparison.getByRole('row').filter({ hasText: from });
  assert.equal(await source.getByRole('cell').first().innerText(), String(item.sentFrom));
  await source.getByRole('button', { name: /^تحويل من هنا/ }).click();
  await review.getByLabel(/الكمية/).fill('3');
  await check(admin, 'restock-comparison');
  await review.getByRole('button', { name: 'تأكيد وإشعار المرسل' }).click();
  const ref = (await review.getByRole('list', { name: 'تحويلات البند' }).getByRole('button', { name: /^TR-/ }).innerText()).trim();
  const allocation = db.prepare('SELECT stock_transfer_id FROM restock_request_allocations WHERE product_request_id = ?').get(line.id)!;
  assert.equal(ref, `TR-${String(allocation.stock_transfer_id).padStart(4, '0')}`);
  const transfer = () => db.prepare('SELECT * FROM stock_transfers WHERE id = ?').get(allocation.stock_transfer_id)!;
  const planned = transfer();
  assert.deepEqual([planned.status, planned.from_store_id, planned.to_store_id, planned.product_id, planned.quantity],
    ['awaiting_sender', item.source, item.destination, item.id, 3]);
  balances(item.sentFrom, 0, 0);

  async function openTransfer(page: Page) {
    await page.goto('/store/products?tab=transfers');
    await page.getByLabel('بحث في التحويلات').fill(ref);
    await page.getByRole('row').filter({ hasText: ref }).getByRole('button', { name: item.name }).click();
    return page.getByRole('dialog', { name: item.name });
  }
  const sending = await openTransfer(sender);
  await sending.getByRole('button', { name: /تأكيد إرسال/ }).click();
  await sending.getByText('بالطريق', { exact: true }).first().waitFor();
  assert.equal(transfer().status, 'in_transit');
  balances(item.sentFrom, 3, 0);
  await check(sender, 'transfer-shipped');

  const receiving = await openTransfer(receiver);
  const count = receiving.getByLabel(`الكمية المستلمة الآن ${ref}`);
  const receive = receiving.getByRole('button', { name: 'تأكيد استلام الكمية' });
  await count.fill('4');
  await receiving.getByRole('alert').filter({ hasText: 'بين 1 و3' }).waitFor();
  assert.ok(await receive.isDisabled());
  await count.fill('1');
  await receive.click();
  await receiving.getByText('نقص قيد التحقق', { exact: true }).first().waitFor();
  assert.equal(transfer().received_quantity, 1);
  balances(item.sentFrom - 1, 2, 1);
  await check(receiver, 'transfer-partial');

  async function showStock(page: Page, physical: number, held: number, state: string) {
    await page.goto('/store/products?tab=transfers');
    await page.getByRole('button', { name: 'عرض أرصدة المواقع' }).click();
    const dialog = page.getByRole('dialog', { name: 'أرصدة المواقع' });
    await dialog.getByLabel('بحث في أرصدة المواقع').fill(code);
    const row = dialog.getByRole('row').filter({ hasText: code });
    await row.waitFor();
    assert.deepEqual(await row.getByRole('cell').allInnerTexts(),
      [physical, held, physical - held].map(n => countWords('piece', n, 'ar')));
    await check(page, state);
  }
  await showStock(sender, item.sentFrom - 1, 2, 'sender-shortage');
  const found = await openTransfer(sender);
  await found.getByLabel(`الكمية التي عُثر عليها ${ref}`).fill('1');
  await found.getByRole('button', { name: 'إبلاغ عن كمية وُجدت' }).click();
  await found.getByRole('region', { name: 'سجل الحركة' }).getByText(/أبلغ عن العثور/).waitFor();
  balances(item.sentFrom - 1, 2, 1);

  await admin.goto('/admin/notifications');
  await admin.getByRole('main').getByRole('listitem').filter({ hasText: ref }).getByRole('button').first().click();
  const resolution = admin.getByRole('dialog', { name: item.name });
  await resolution.getByRole('button', { name: 'اعتماد الكمية الموجودة' }).click();
  await resolution.getByText(/اعتمد فك/).waitFor();
  balances(item.sentFrom - 1, 1, 1);
  const reason = 'فقدت قطعة واحدة أثناء النقل بين الفرعين';
  await resolution.getByLabel('الكمية المفقودة وسببها').fill('1');
  const loss = resolution.getByRole('button', { name: 'تسجيل فاقد' });
  assert.ok(await loss.isDisabled());
  await resolution.getByLabel('سبب الفاقد').fill(reason);
  await loss.click();
  await resolution.getByText('أُغلقت المتابعة').first().waitFor();
  await check(admin, 'transfer-resolved');
  assert.equal(transfer().status, 'resolved');
  balances(item.sentFrom - 2, 0, 1);
  const events = db.prepare(`SELECT event_type, quantity, reason FROM stock_transfer_events
    WHERE stock_transfer_id = ? ORDER BY id`).all(allocation.stock_transfer_id);
  assert.deepEqual(events.map(e => [e.event_type, e.quantity]), [
    ['created', null], ['shipped', 3], ['receipt', 1], ['found_reported', 1], ['found_released', 1], ['lost', 1],
  ]);
  assert.equal(events.at(-1)?.reason, reason);
  const notices = db.prepare(`SELECT audience, store_id FROM system_notifications
    WHERE json_extract(translation, '$.reference') = ? AND json_extract(translation, '$.key') = 'transfer_resolved'
    ORDER BY store_id`).all(ref);
  assert.deepEqual(notices.map(n => n.store_id), [null, ...[item.source, item.destination].sort((a, b) => a - b)]);
  assert.equal(notices[0].audience, 'admin');

  await showStock(sender, item.sentFrom - 2, 0, 'sender-final');
  await showStock(receiver, item.sentTo + 1, 0, 'receiver-final');
  for (const [page, direction, site, state] of [
    [sender, 'تحويل صادر', to, 'sender-log'], [receiver, 'تحويل وارد', from, 'receiver-log'],
  ] as const) {
    await page.goto('/store/daily-log?section=transfers');
    const log = page.getByRole('main');
    await log.getByRole('searchbox').fill(ref);
    const row = log.getByRole('table', { name: 'النقل بين المتاجر' }).getByRole('row').filter({ hasText: ref });
    await row.getByText(direction, { exact: true }).waitFor();
    assert.ok((await row.innerText()).includes(site));
    await row.getByText('1', { exact: true }).waitFor();
    await row.getByRole('button', { name: ref }).click();
    await page.getByTestId('entry-panel').getByRole('row').filter({ hasText: item.name }).getByText('1', { exact: true }).waitFor();
    await check(page, state);
  }
  assert.deepEqual(capturedEmails(), []);
});
