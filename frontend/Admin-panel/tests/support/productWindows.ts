import { expect } from 'e2e';

/**
 * Adds a card through the direct-add window of the Arabic «إدارة المنتجات» page, which `main`
 * shows, and returns its product id.
 */
export async function directAdd({ browser, screen, main }, productName: string, photos: string[]) {
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  await draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles(photos);
  await expect(draft.getByRole('article')).toHaveCount(photos.length);
  await expect(draft.getByRole('alert')).toHaveCount(0);
  await intake.getByRole('tab', 'المعلومات').tap();
  await intake.getByLabel('اسم المنتج').fill(productName);
  await intake.getByLabel('السعر المعتمد').fill('210');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس دمشقي');
  await intake.getByLabel('الكمية المتاحة').fill('2');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي · مستودع' });
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add', { timeout: 60_000 }),
    intake.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  return (await response.json()).data.request.resolved_product.id as number;
}

/** Opens the «تعديل المنتج وصوره» window of `productName` and returns its gallery region. */
export async function openEditWindow({ screen, main }, productName: string) {
  const row = main.getByRole('row').filter({ hasText: productName });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  return screen.getByRole('dialog', `تعديل المنتج وصوره: ${productName}`).getByRole('region', 'إدارة صور المنتج');
}
