import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import {
  ARABIC_INDIC_DIGITS, fitsViewport, heldOutProducts, imageLoaded, inputs, judgeScreen, mainText, note,
  observeFetches, query, serviceCalls, staffLogin, usePreferences,
} from './support/round';
import { budgetField, next } from '../tests/support/customOrderForm.ts';
import { accountButton, goTo } from '../tests/support/header.ts';
import { expectSceneInOrder, madePicture, makeButton, orderLink, pictured, whereField } from '../tests/support/scene.ts';

// A value from the backend source that owns it, so the tests follow it when it changes.
function fromBackend(file: string, pattern: RegExp): string {
  const match = readFileSync(path.join('../../backend', file), 'utf8').match(pattern);
  if (!match) throw new Error(`scenes.e2e.ts: ${pattern} is not in backend/${file}`);
  return match[1];
}

// Each test here spends exactly one Gemini image generation through the real scene service.
// Laravel gives up on the service after SCENE_SERVICE_TIMEOUT (its default in
// config/services.php); the browser waits longer, so a Laravel timeout arrives as an answer.
const SCENE_SERVICE_TIMEOUT_S = Number(fromBackend('config/services.php', /env\('SCENE_SERVICE_TIMEOUT', (\d+)\)/));
const GENERATION = { timeout: (SCENE_SERVICE_TIMEOUT_S + 30) * 1000 };
const THEME = 'جدار دمشقي عتيق';
// The largest customer scene the server returns (SceneGenerationService::CUSTOMER_EDIT_MAX_BYTES).
const MAX_DOWNLOAD_BYTES = fromBackend('app/Services/shared/SceneGenerationService.php', /CUSTOMER_EDIT_MAX_BYTES = ([\d\s*]+);/)
  .split('*').reduce((product, factor) => product * Number(factor), 1);

function count(sql: string, ...params: (string | number)[]): number {
  return Number(query<{ c: number }>(sql, ...params)[0].c);
}

/** The first product that the page offers. Every product of the round has a photo of the owner's. */
const firstProduct = (screen: Screen, dialog: string) => screen.getByRole('dialog', dialog).getByRole('listitem').getByRole('button').first();

test('path C: a product of the shop in a photo of a room becomes exactly one generated scene, ready to download and order', { session: 'customer', tags: ['live-model', 'case:scene-c', 'case:scene-duplicate', 'case:scene-download', 'case:scene-handoff', 'case:combo-digits'] }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  const place = inputs().scenes.customerPlace;
  const words = 'ضعه على الطاولة التي في وسط الغرفة';
  await usePreferences(browser, 'customer', 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 900 });
  const generations = await observeFetches(browser, '/api/customers/scene/customer-edit');
  const rowsBefore = count('select count(*) c from customer_scene_edits');
  const callsBefore = serviceCalls('scene-generation', '/customer-edit');

  await app.open('/');
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 15_000 });
  await goTo(screen, 'المنتج في غرفتك');
  await main.getByRole('region', 'المنتج', { exact: true }).getByRole('button', 'اختر منتجاً').tap();
  await firstProduct(screen, 'أي منتج تريد أن تراه؟').tap();
  const product = await browser.evaluate(() => document.querySelector('.rm-slot > strong')!.textContent!);
  await main.getByRole('region', 'صورة المكان').getByRole('button', 'ارفع صورة المكان').setInputFiles(place.file);
  await expect(main.getByRole('img', 'صورة المكان التي اخترتها')).toBeVisible();
  await whereField(screen).fill(words);

  // Two clicks in one task, faster than any re-render: the page must still send one request.
  await expect(makeButton(screen)).toBeEnabled();
  const generated = browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/, GENERATION);
  await browser.evaluate(() => {
    const button = [...document.querySelectorAll('main button')].find((one) => one.textContent === 'اصنع الصورة');
    if (!(button instanceof HTMLButtonElement)) throw new Error('The button that makes the picture was not found');
    button.click();
    button.click();
  });
  const response = await generated;
  expect(response.status).toBe(200);
  const scene = await response.json();
  await expect(madePicture(screen, words)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => imageLoaded(browser, words)).toBe(true);
  expect(await generations()).toEqual({ started: 1, aborted: 0, settled: 1 });
  expect(count('select count(*) c from customer_scene_edits')).toBe(rowsBefore + 1);
  expect(serviceCalls('scene-generation', '/customer-edit').total).toBe(callsBefore.total + 1);
  await judgeScreen(agent, 'the made picture shows the room of the photo of the place, and the chosen product of the shop stands in it at a believable size');
  expect(ARABIC_INDIC_DIGITS.test(await mainText(browser))).toBe(false);
  await app.screenshot('scene-path-c-result-ar-light-1280');

  const download = await browser.waitForDownload(() => main.getByRole('button', 'احفظ الصورة').tap());
  expect(download.suggestedFilename).toBe(`damascene-scene-${scene.id}.jpg`);
  const bytes = readFileSync(download.absolutePath);
  expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(statSync(download.absolutePath).size).toBeLessThanOrEqual(MAX_DOWNLOAD_BYTES);
  note('path C', { sceneId: scene.id, downloadBytes: bytes.length });

  await expect(pictured(screen, product)).toBeVisible();
  await orderLink(screen).tap();
  await expectSceneInOrder(screen, product);
  await expect.poll(() => count('select count(*) c from customer_scene_edits where id = ? and used_in_order = 1', scene.id)).toBe(1);
  const ordersBefore = count('select count(*) c from special_orders where photo is not null');
  await budgetField(main).fill('500');
  await next(main, 'مراجعة وإرسال');
  await main.getByRole('button', 'إرسال الطلب').tap();
  await expect(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible({ timeout: 15_000 });
  expect(count('select count(*) c from special_orders where photo is not null')).toBe(ordersBefore + 1);
});

// Leaving aborts the browser's request only: the provider job is not cancelled, so this test
// records whether it still finished (and was billed) and whether the server kept its result.
test('leaving the room page while the picture is made keeps the new page, on an English dark phone', { session: 'customer', tags: ['case:scene-leave', 'case:combo-en', 'case:combo-dark', 'case:combo-mobile', 'case:combo-digits'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const place = inputs().scenes.customerPlace;
  await usePreferences(browser, 'customer', 'en', 'dark');
  await browser.setViewport({ width: 390, height: 844 });
  const generations = await observeFetches(browser, '/api/customers/scene/customer-edit');
  const rowsBefore = count('select count(*) c from customer_scene_edits');
  const callsBefore = serviceCalls('scene-generation', '/customer-edit');

  await app.open('/');
  await app.open('/scene-editor');
  const words = main.getByRole('textbox', /^Where should we put it\?/);
  await expect(words).toBeVisible({ timeout: 15_000 });
  await main.getByRole('region', 'The product').getByRole('button').tap();
  await firstProduct(screen, 'Which product do you want to see?').tap();
  await main.getByRole('region', 'Photo of the place').getByRole('button').first().setInputFiles(place.file);
  await words.fill('On the table in the middle of the room');
  await main.getByRole('button', 'Make the picture').tap();
  await expect.poll(generations).toEqual({ started: 1, aborted: 0, settled: 0 });
  // The digits rule (#133) is the room page's; the home page it leaves for is not an AI path.
  expect(ARABIC_INDIC_DIGITS.test(await mainText(browser))).toBe(false);

  await screen.getByRole('banner').getByRole('link', 'Damascene Art', { exact: true }).tap();
  await expect(words).toHaveCount(0);
  expect(await generations()).toEqual({ started: 1, aborted: 1, settled: 0 });
  expect(await browser.evaluate(() => window.location.pathname)).toBe('/');

  // Recorded, not asserted: whether the service still answered after the customer left (its log
  // shows the request once it ends), and whether Laravel kept the scene it paid for.
  let after = callsBefore;
  for (const deadline = Date.now() + GENERATION.timeout; after.total === callsBefore.total && Date.now() < deadline;) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    after = serviceCalls('scene-generation', '/customer-edit');
  }
  note('leave mid-generation', {
    serviceAnswered: after.total > callsBefore.total,
    serviceStatus: after.ok > callsBefore.ok ? 200 : after.total > callsBefore.total ? 'not 2xx' : 'no answer in time',
    sceneRowKept: count('select count(*) c from customer_scene_edits') === rowsBefore + 1,
  });
  expect(await browser.evaluate(() => window.location.pathname)).toBe('/');
  await expect(main.getByRole('region', 'Your picture')).toHaveCount(0);
  await expect(main.getByRole('alert')).toHaveCount(0);
  expect(await fitsViewport(browser)).toBe(true);
  await app.screenshot('scene-left-mid-generation-en-dark-390');
});

test('path B: an admin generates a marketing scene for a real product, ready to save to its gallery', { tags: ['live-model', 'case:scene-b', 'case:combo-dark', 'case:combo-digits'] }, async (fixtures) => {
  const { app, agent, browser, screen } = fixtures;
  const main = screen.getByRole('main');
  const excluded = heldOutProducts();
  const product = query<{ id: number; name: string; images: number }>(
    `select p.id, p.name, count(i.id) images from products p join product_images i on i.product_id = p.id
     where p.name not in (${excluded.map(() => '?').join(', ')})
     group by p.id having images between 2 and 4 order by p.id limit 1`,
    ...excluded,
  )[0];
  const primaryBefore = query<{ id: number }>('select id from product_images where product_id = ? and is_primary = 1', product.id);
  expect(primaryBefore).toHaveLength(1);
  await usePreferences(browser, 'staff', 'ar', 'dark');
  await browser.setViewport({ width: 1280, height: 900 });

  await staffLogin(fixtures, 'admin', '/admin/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('navigation').getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('ابحث عن منتج').fill(product.name);
  await main.getByRole('option', new RegExp(`#${product.id}$`)).tap();
  const picker = main.getByRole('group', 'اختيار صورة المصدر للمشهد التسويقي');
  await expect(picker.getByRole('button')).toHaveCount(product.images, { timeout: 10_000 });
  await expect(main.getByText('سيُنشأ المشهد من الصورة الأساسية تلقائياً (أو اختر صورة أخرى أعلاه).')).toBeVisible();
  await main.getByRole('button', `اختيار النمط: ${THEME}`).tap();

  const [generated] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing', GENERATION),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generated.status).toBe(200);
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => imageLoaded(browser, 'المشهد التسويقي المُولَّد')).toBe(true);
  await judgeScreen(agent, 'the generated marketing scene shows a handcrafted Damascene piece in a styled setting with an old Damascus wall');
  expect(ARABIC_INDIC_DIGITS.test(await mainText(browser))).toBe(false);
  await app.screenshot('scene-path-b-result-ar-dark-1280');

  const [saved] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing/*/save'),
    main.getByRole('button', 'حفظ في معرض المنتج').tap(),
  ]);
  expect(saved.status).toBe(200);
  await expect(main.getByRole('status')).toContainText('تم حفظ المشهد في معرض المنتج');
  const gallery = query<{ id: number; source: string; is_primary: number; image_path: string }>(
    'select id, source, is_primary, image_path from product_images where product_id = ? order by id',
    product.id,
  );
  expect(gallery).toHaveLength(product.images + 1);
  const scenes = gallery.filter((image) => image.source === 'marketing_scene');
  expect(scenes).toHaveLength(1);
  expect(scenes[0].is_primary).toBe(0);
  expect(gallery.filter((image) => image.is_primary === 1).map((image) => image.id)).toEqual([primaryBefore[0].id]);

  // The customer storefront shows the saved scene in the product's gallery.
  await browser.clearCookies();
  await app.open(`/products/${product.id}`);
  const sceneFile = scenes[0].image_path.split('/').pop();
  await expect.poll(() => browser.evaluate((file: string) => (
    Array.from(document.images).some((image) => image.currentSrc.endsWith(file) && image.naturalWidth > 0)
  ), sceneFile), { timeout: 15_000 }).toBe(true);
  note('path B', { productId: product.id, galleryBefore: product.images });
});

test('path A: a branch attaches a generated scene to its product request for central approval', { tags: ['live-model', 'case:scene-a'] }, async (fixtures) => {
  const { app, agent, browser, screen } = fixtures;
  const main = screen.getByRole('main');
  const photo = inputs().scenes.branchRequest;
  const name = `جولة حية ${Date.now()}`;
  await usePreferences(browser, 'staff', 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 900 });

  await staffLogin(fixtures, 'manager', '/store/staff/login');
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم المنتج').fill(name);
  await intake.getByLabel('المادة والمواصفات').fill('محفظة يد مطعّمة بالصدف والموزاييك');
  await intake.getByLabel('السعر المقترح').fill('180');
  await intake.getByLabel('الكمية الواردة').fill('2');
  await intake.getByLabel('اختيار صور المعرض').setInputFiles(photo.file);
  const [createdResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    intake.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(createdResponse.status).toBe(201);
  const request = (await createdResponse.json()).data.request;

  await navigation.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'إرفاق مشهد تسويقي بطلب المنتج', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('طلبك لإضافة منتج أو تعديل صورته').selectOption({ value: String(request.id) });
  await expect.poll(() => imageLoaded(browser, 'صورة المنتج المرفقة بالطلب')).toBe(true);
  await screen.getByRole('button', `اختيار النمط: ${THEME}`).tap();
  const [sceneResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests/*/scene', GENERATION),
    screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap(),
  ]);
  expect(sceneResponse.status).toBe(200);
  await expect(screen.getByRole('img', 'معاينة المشهد التسويقي')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => imageLoaded(browser, 'معاينة المشهد التسويقي')).toBe(true);
  await expect(main.getByText('المشهد مرفق بالطلب وينتظر قرار المراجع المركزي.')).toBeVisible();
  await judgeScreen(agent, 'the marketing scene preview shows a handcrafted inlaid clutch or box in a styled setting');
  await app.screenshot('scene-path-a-branch-ar-light-1280');

  await staffLogin(fixtures, 'admin', '/admin/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  const card = main.getByRole('article').filter({ hasText: name });
  await card.getByRole('button', /مراجعة الطلب/).tap();
  const review = screen.getByRole('dialog', /مراجعة الطلب/);
  const sceneAlt = `المشهد التسويقي للطلب ${request.number}`;
  await expect(review.getByRole('img', sceneAlt)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => imageLoaded(browser, sceneAlt)).toBe(true);
  const proposed = review.getByRole('region', 'صور الطلب المرفوعة');
  await expect(proposed.getByRole('article')).toHaveCount(1);
  const [added] = await Promise.all([
    browser.waitForResponse(`**/api/admin/product-requests/${request.id}/gallery/scene`),
    review.getByRole('button', 'إضافة إلى المعرض').tap(),
  ]);
  expect(added.status).toBe(200);
  await expect(proposed.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect(proposed.getByRole('article', 'صورة المنتج رقم 2').getByText('مشهد تسويقي')).toBeVisible();
  const [reviewed] = await Promise.all([
    browser.waitForResponse(`**/api/admin/product-requests/${request.id}/review`),
    review.getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(reviewed.status).toBe(200);
  const decided = (await reviewed.json()).data.request;
  expect(decided.proposal.marketing_scene.status).toBe('approved');
  const sceneEntries = decided.proposal.gallery.entries.filter((entry: { source: string }) => entry.source === 'marketing_scene');
  expect(sceneEntries).toHaveLength(1);
  expect(sceneEntries[0].is_primary).toBe(false);
  expect(count(
    "select count(*) c from product_images where source_product_request_id = ? and source = 'marketing_scene' and is_primary = 0",
    request.id,
  )).toBe(1);
  note('path A', { requestId: request.id, requestNumber: request.number });
});
