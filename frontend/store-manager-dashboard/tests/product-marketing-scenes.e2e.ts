import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('a branch attaches a marketing scene for central approval', async ({ app, screen, browser }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const product = `E2E Scene Vase ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة صنف جديد').tap();

  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('مزهرية خزفية بزخرفة شامية');
  await intake.getByLabel('السعر المقترح').fill('180');
  await intake.getByLabel('الكمية الواردة').fill('2');
  await intake.getByLabel('صورة الصنف').setInputFiles('tests/fixtures/product-request.png');
  const [createdResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    intake.getByRole('button', 'إرسال للمراجعة').tap(),
  ]);
  expect(createdResponse.status).toBe(201);
  const created = await createdResponse.json();
  const requestId = created.data.request.id;
  const requestNumber = created.data.request.number;

  const requestCard = () => main.getByRole('article').filter({ hasText: product });
  const imageIsLoaded = (alt: string) => browser.evaluate((label: string) => {
    const image = Array.from(document.images).find((item) => item.alt === label);
    return Boolean(image?.complete && image.naturalWidth > 0);
  }, alt);
  await expect(requestCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });

  await navigation.getByRole('button', 'مشهد تسويقي').tap();
  await expect(main.getByRole('heading', 'إرفاق مشهد تسويقي بطلب المنتج', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('طلب المنتج').selectOption({ value: String(requestId) });
  const sourceImageAlt = 'صورة المنتج المرفقة بالطلب';
  await expect(screen.getByRole('img', sourceImageAlt)).toBeVisible();
  await expect.poll(() => imageIsLoaded(sourceImageAlt)).toBe(true);
  await screen.getByRole('button', 'اختيار النمط: دمشق القديمة').tap();

  const [sceneResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests/*/scene'),
    screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap(),
  ]);
  expect(sceneResponse.status).toBe(200);
  const previewImageAlt = 'معاينة المشهد التسويقي';
  await expect(screen.getByRole('img', previewImageAlt)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => imageIsLoaded(previewImageAlt)).toBe(true);
  await expect(main.getByText('المشهد مرفق بالطلب وينتظر قرار المراجع المركزي.')).toBeVisible();

  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'حسابي').tap();
  await main.getByRole('button', 'تسجيل الخروج').tap();
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات')).toBeVisible({ timeout: 15_000 });
  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'مراجعة طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });

  const reviewCard = () => main.getByRole('article').filter({ hasText: product });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  const reviewImageAlt = `المشهد التسويقي للطلب ${requestNumber}`;
  await expect(reviewCard().getByRole('img', reviewImageAlt)).toBeVisible();
  await expect.poll(() => imageIsLoaded(reviewImageAlt)).toBe(true);
  await reviewCard().getByLabel(`اعتماد المشهد التسويقي ${requestNumber}`).check();
  const [reviewResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${requestId}/review`),
    reviewCard().getByRole('button', 'اعتماد الإضافة').tap(),
  ]);
  expect(reviewResponse.status).toBe(200);
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(reviewCard().getByText('أُضيف المشهد التسويقي إلى معرض المنتج.')).toBeVisible({ timeout: 10_000 });
});
