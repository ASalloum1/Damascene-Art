import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach } from 'e2e';
import type { Locator } from 'playwright-core';
import { MAX_GALLERY_IMAGE_BYTES, MAX_GALLERY_IMAGES } from '../../shared/productGallery.mjs';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { journey } from './shop.js';

afterEach(removeRealSizePhotos);

async function loaded(image: Locator) {
  await image.waitFor();
  return image.evaluate(async (photo: HTMLImageElement) => {
    await photo.decode();
    return photo.src;
  });
}

journey('A branch product and its marketing scene enter the customer gallery together only after review', async ({ login, db, check }) => {
  const branch = await login('manager');
  const online = await login('online');
  const customer = await login('customer');
  const model = 'JasmineVase125';
  const name = `مزهرية زجاجية ${model}`;
  const product = db.prepare('select id, new_price from products where name = ?');
  assert.equal(product.get(name), undefined);
  await branch.goto('/store/products');
  await branch.getByRole('button', { name: 'إضافة منتج', exact: true }).click();
  const add = branch.getByRole('dialog', { name: 'إضافة منتج جديد' });
  const info = add.getByRole('tab', { name: 'المعلومات' });
  if (await info.isVisible()) await info.click();
  await add.getByLabel('اسم المنتج').fill(name);
  await add.getByLabel('المادة والمواصفات').fill('مزهرية زجاجية بزخارف الياسمين');
  await add.getByLabel('السعر المقترح').fill('95');
  await add.getByLabel('الكمية المتاحة').fill('2');
  if (await info.isVisible()) await add.getByRole('tab', { name: 'الصور والمشهد' }).click();
  // Fill the gallery, keeping the last place for the scene. The original differs from the stand-in's output.
  const photos = Array.from({ length: MAX_GALLERY_IMAGES - 1 }, (_, index) =>
    realSizePhoto('../Admin-panel/tests/fixtures/gallery-landscape.png', `vase-${index}.png`, MAX_GALLERY_IMAGE_BYTES));
  await add.getByLabel('اختيار صور المعرض').setInputFiles(photos);
  const scene = add.getByRole('region', { name: 'مشهد تسويقي' });
  await scene.getByRole('button', { name: 'توليد المشهد' }).click();
  const preview = await loaded(scene.getByRole('img', { name: 'معاينة المشهد التسويقي المقترح' }));
  const generated = await branch.request.get(preview);
  assert.equal(generated.status(), 200);
  await scene.getByRole('button', { name: 'إضافة إلى المعرض' }).click();
  const last = `صورة المنتج رقم ${MAX_GALLERY_IMAGES}`;
  const proposed = add.getByRole('article', { name: last });
  await proposed.getByText('مشهد تسويقي').scrollIntoViewIfNeeded();
  await check(branch, 'branch-gallery');
  const creation = branch.waitForResponse('**/api/store-manager/product-requests');
  await add.getByRole('button', { name: 'إرسال طلب الإضافة' }).click();
  const created = await creation;
  assert.equal(created.status(), 201);
  const { id } = (await created.json()).data.request;
  const row = branch.getByRole('row').filter({ hasText: name });
  await row.getByText('بانتظار المراجعة').waitFor();
  await check(branch, 'branch-pending');

  const request = db.prepare(`select r.status, r.store_id, r.resolved_product_id, r.quantity,
    json_extract(r.proposal,'$.marketing_scene.status') as scene,
    json_extract(r.proposal,'$.marketing_scene.published_at') as published,
    sender.email as sender, reviewer.email as reviewer from product_requests r
    join users sender on sender.id = r.requester_id left join users reviewer on reviewer.id = r.reviewer_id
    where r.id = ? and r.type = 'addition'`);
  const pending = request.get(id)!;
  assert.equal(pending.sender, 'manager1@example.com');
  assert.equal(pending.status, 'pending');
  assert.equal(pending.scene, 'pending');
  assert.equal(pending.published, null);
  assert.equal(pending.resolved_product_id, null);
  assert.equal(product.get(name), undefined);
  assert.equal(db.prepare('select id from product_images where source_product_request_id = ?').get(id), undefined);
  assert.deepEqual(db.prepare('select audience from system_notifications where link like ? and description like ? order by audience')
    .all(`%&request=${id}`, `%${name}%`).map(item => item.audience), ['admin', 'online-manager']);

  const shop = customer.getByRole('main');
  await customer.goto(`/search?q=${encodeURIComponent(model)}`);
  await shop.getByRole('status').filter({ hasText: 'لم نجد شيئاً' }).waitFor();
  const card = shop.getByRole('link', { name: new RegExp(name) });
  assert.equal(await card.count(), 0);
  // Approval publishes the gallery, not permission to sell from this branch (ADRs 0006 and 0056).
  await customer.goto('/shop?sold_out=1');
  await shop.getByText(/يمكنك طلب منتج مشابه كطلب مخصص/).first().waitFor();
  assert.equal(await card.count(), 0);
  await check(customer, 'hidden-before-review');

  await online.getByRole('button', { name: /^الإشعارات/ }).click();
  const bell = online.getByRole('dialog', { name: 'لوحة الإشعارات' });
  await bell.getByRole('button').filter({ hasText: 'طلب إضافة جديد' }).filter({ hasText: name }).click();
  const review = online.getByRole('dialog', { name: /مراجعة الطلب/ });
  const submitted = review.getByRole('article', { name: last });
  await submitted.getByText('مشهد تسويقي').scrollIntoViewIfNeeded();
  const privateScene = await loaded(submitted.locator('img'));
  const seen = await online.request.get(privateScene);
  assert.ok((await seen.body()).equals(await generated.body()));
  // The reviewer has a signed link. Its path alone must not serve a draft.
  assert.equal((await customer.request.get(new URL(privateScene).pathname)).status(), 403);
  await check(online, 'review-proposal');
  const [decision] = await Promise.all([
    online.waitForResponse('**/api/online-manager/product-requests/' + id + '/review'),
    review.getByRole('button', { name: 'قبول', exact: true }).click(),
  ]);
  assert.equal(decision.status(), 200);
  const approved = request.get(id)!;
  assert.equal(approved.status, 'approved');
  assert.equal(approved.reviewer, 'online.manager@example.com');
  assert.equal(approved.scene, 'approved');
  assert.ok(approved.published);
  const productId = approved.resolved_product_id!;
  assert.deepEqual({ ...product.get(name) }, { id: productId, new_price: 95 });
  assert.deepEqual({ ...db.prepare('select quantity, reserved_quantity from store_stock_balances where store_id = ? and product_id = ?')
    .get(pending.store_id, productId) }, { quantity: 2, reserved_quantity: 0 });
  const gallery = db.prepare(`select source, image_path, is_primary, source_product_request_id from product_images
    where product_id = ? order by sort_order`).all(productId);
  assert.deepEqual(gallery.map(image => image.source), [...photos.map(() => 'uploaded'), 'marketing_scene']);
  assert.deepEqual(gallery.map(image => image.is_primary), gallery.map((_, index) => Number(index === 0)));
  assert.equal(gallery.at(-1)?.source_product_request_id, id);
  await branch.reload();
  await branch.getByRole('group', { name: 'حالة الطلبات' }).getByRole('button', { name: 'كل الحالات' }).click();
  await row.getByText('تم الاعتماد').waitFor();
  await check(branch, 'branch-approved');
  await customer.reload();
  await card.click();
  await customer.waitForURL(`/products/${productId}`);
  await shop.getByRole('heading', { name, level: 1 }).waitFor();
  const shown = shop.getByRole('button', { name: 'كبّر الصورة' }).locator('img:not([alt=""])');
  const first = await loaded(shown);
  assert.ok(first.endsWith(String(gallery[0].image_path)));
  assert.ok((await (await customer.request.get(first)).body()).equals(readFileSync(photos[0])));
  await shop.getByRole('button', { name: `الصورة ${gallery.length} من ${gallery.length}` }).click();
  const published = await loaded(shown);
  assert.ok(published.endsWith(String(gallery.at(-1)!.image_path)));
  assert.ok((await (await customer.request.get(published)).body()).equals(await generated.body()));
  await check(customer, 'published-scene');
  assert.equal(capturedEmails().length, 0);
});
