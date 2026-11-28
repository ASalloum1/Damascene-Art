import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

for (const variant of ['A']) {
  test(`variant ${variant} finalizes reviewed images on approval and reopen`, async ({ app, screen, browser }) => {
    await app.open(`/?prototype=product-multi-images&variant=${variant}`);
    await screen.getByRole('button', 'إغلاق', { exact: true }).tap();
    await screen.getByRole('button', 'مراجعة الطلبات', { exact: true }).tap();
    await screen.getByRole('button', /EDIT-037/).tap();
    const pending = screen.getByRole('region', 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)', { exact: true });
    await expect(pending.getByText('2 / 5', { exact: true })).toBeVisible();
    await expect(pending.getByText('مضافة', { exact: true })).toHaveCount(1);
    await expect(pending.getByText('مطلوب حذفها', { exact: true })).toBeVisible();
    await screen.getByRole('button', 'قبول', { exact: true }).tap();
    await expect(screen.getByText('القرار محفوظ في سجل المراجعة', { exact: true })).toBeVisible();
    const approved = screen.getByRole('region', 'الصور المقترحة / المعتمدة', { exact: true });
    await expect(approved.getByText('2 / 5', { exact: true })).toBeVisible();
    await expect(approved.getByText('مضافة', { exact: true })).toHaveCount(0);
    await expect(approved.getByText('مطلوب حذفها', { exact: true })).toHaveCount(0);
    await expect(approved.getByRole('button', /^تكبير الصورة \d:/)).toHaveCount(2);
    await screen.getByRole('button', 'العودة إلى الطلبات', { exact: true }).tap();
    await screen.getByRole('button', 'كل الحالات', { exact: true }).tap();
    await screen.getByRole('button', /EDIT-037/).tap();
    await expect(approved.getByRole('button', /^تكبير الصورة \d:/)).toHaveCount(2);
    await expect(approved.getByText('مضافة', { exact: true })).toHaveCount(0);
    await expect(approved.getByText('مطلوب حذفها', { exact: true })).toHaveCount(0);
    await app.screenshot(`multi-images-${variant}-approved`);
    expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test(`variant ${variant} shows change tags and restores removals across languages and themes`, async ({ app, screen, browser }) => {
    await browser.setViewport({ width: 1440, height: 960 });
    await app.open(`/?prototype=product-multi-images&variant=${variant}`);
    await screen.getByRole('button', 'إغلاق', { exact: true }).tap();
    await screen.getByRole('button', 'مراجعة الطلبات', { exact: true }).tap();
    await screen.getByRole('button', /EDIT-037/).tap();
    const gallery = screen.getByRole('region', 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)', { exact: true });
    await expect(gallery.getByText('مضافة', { exact: true })).toHaveCount(1);
    await expect(gallery.getByText('مطلوب حذفها', { exact: true })).toHaveCount(1);
    await expect(gallery.getByRole('button', /^تكبير الصورة \d:/)).toHaveCount(3);
    await expect(screen.getByRole('complementary','مبدّل بدائل الواجهة التجريبية',{exact:true})).toHaveCount(0);
    expect(await browser.evaluate(() => {
      const upload = document.querySelector('[aria-label="منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار"]')!;
      const card = upload.parentElement!.querySelector('article')!;
      const lastCard = upload.parentElement!.querySelector('article:last-of-type')!;
      const uploadBox = upload.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      return getComputedStyle(upload.parentElement!).display === 'grid'
        && Math.abs(uploadBox.width - cardBox.width) < 2
        && upload === upload.parentElement!.lastElementChild
        && upload.previousElementSibling === lastCard
        && uploadBox.top >= lastCard.getBoundingClientRect().top;
    })).toBe(true);
    await app.screenshot(`multi-images-${variant}-pending-light-ar`);
    await gallery.getByRole('button', /^إبقاء الصورة/).tap();
    await expect(gallery.getByText('3 / 5', { exact: true })).toBeVisible();
    await expect(gallery.getByText('مطلوب حذفها', { exact: true })).toHaveCount(0);
    await browser.keyboard.press('Escape');
    await screen.getByRole('button', 'تبديل المظهر الفاتح والداكن', { exact: true }).tap();
    await screen.getByRole('button', /EDIT-037/).tap();
    expect(await browser.evaluate(() => document.body.dataset.theme)).toBe('dark');
    await app.screenshot(`multi-images-${variant}-pending-dark-ar`);
    await browser.keyboard.press('Escape');
    await screen.getByRole('button', 'التبديل إلى الإنكليزية', { exact: true }).tap();
    await screen.getByRole('button', /EDIT-037/).tap();
    const english = screen.getByRole('region', 'Proposed Photos (Editable before Approval)', { exact: true });
    await expect(english.getByText('Added', { exact: true })).toHaveCount(1);
    await expect(english.getByText('To Remove', { exact: true })).toHaveCount(0);
    await browser.setViewport({ width: 390, height: 844 });
    expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await browser.evaluate(() => {
      const upload = document.querySelector('[aria-label="Upload product photos by dragging or clicking"]')!;
      const lastCard = upload.parentElement!.querySelector('article:last-of-type')!;
      return upload === upload.parentElement!.lastElementChild
        && upload.getBoundingClientRect().top >= lastCard.getBoundingClientRect().bottom;
    })).toBe(true);
    await app.screenshot(`multi-images-${variant}-pending-dark-en-mobile`);
    await browser.keyboard.press('Escape');
    await screen.getByRole('button', 'Switch language to Arabic', { exact: true }).tap();
    await screen.getByRole('button', /EDIT-037/).tap();
    await expect(gallery.getByText('مضافة', { exact: true })).toHaveCount(1);
    expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await app.screenshot(`multi-images-${variant}-pending-dark-ar-mobile`);
  });

  test(`variant ${variant} reviews the scene inside the gallery and saves addition edits`, async ({ app, screen, browser }) => {
    await app.open(`/?prototype=product-multi-images&variant=${variant}`);
    await screen.getByRole('button', 'إغلاق', { exact: true }).tap();
    await screen.getByRole('button', 'مراجعة الطلبات', { exact: true }).tap();
    await screen.getByRole('button', /ADD-203/).tap();
    await expect(screen.getByRole('region', 'المشهد التسويقي المرفق', { exact: true })).toHaveCount(0);
    const gallery = screen.getByRole('region', 'صور الطلب المرفوعة', { exact: true });
    await expect(gallery.getByText('4 / 5', { exact: true })).toBeVisible();
    await expect(gallery.getByRole('button', /^تكبير الصورة 1:.*مشهد/)).toBeVisible();
    await gallery.getByRole('button', 'حذف الصورة 1', { exact: true }).tap();
    await expect(gallery.getByText('3 / 5', { exact: true })).toBeVisible();
    await expect(gallery.getByRole('button', /^تكبير الصورة \d:.*مشهد/)).toHaveCount(0);
    await screen.getByRole('button', 'قبول', { exact: true }).tap();
    await expect(screen.getByText('القرار محفوظ في سجل المراجعة', { exact: true })).toBeVisible();
    await expect(gallery.getByRole('button', /^تكبير الصورة \d:/)).toHaveCount(3);
    await expect(gallery.getByRole('button', /^تكبير الصورة \d:.*مشهد/)).toHaveCount(0);
    await screen.getByRole('button', 'العودة إلى الطلبات', { exact: true }).tap();
    await screen.getByRole('button', 'كل الحالات', { exact: true }).tap();
    await screen.getByRole('button', /ADD-203/).tap();
    await expect(gallery.getByRole('button', /^تكبير الصورة \d:/)).toHaveCount(3);
    await expect(gallery.getByRole('button', /^تكبير الصورة \d:.*مشهد/)).toHaveCount(0);
    await app.screenshot(`multi-images-${variant}-addition-approved`);
    expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('scene button adds one gallery photo, preserves primary and respects the five-photo limit', async ({ app, screen, browser }) => {
  await browser.setViewport({width:1001,height:818});
  await app.open('/?prototype=product-multi-images');
  await screen.getByRole('button','توليد المشهد',{exact:true}).tap();
  await expect(screen.getByRole('button','إضافة إلى المعرض',{exact:true})).toBeEnabled();
  await expect(screen.getByRole('checkbox',/إرفاق|تعيين المشهد/)).toHaveCount(0);
  await expect(screen.getByRole('article')).toHaveCount(2);
  await browser.locator('input[type=file]').setInputFiles(['src/assets/product-catalog-demo.png','src/assets/mosaic-box-prototype.png']);
  await expect(screen.getByText('4 / 5',{exact:true})).toBeVisible();
  const source = screen.getByRole('article','صورة المنتج رقم 1',{exact:true});
  await expect(source).toContainText('رئيسية');
  await screen.getByRole('button','إضافة إلى المعرض',{exact:true}).tap();
  await expect(screen.getByText('5 / 5',{exact:true})).toBeVisible();
  await expect(screen.getByRole('article')).toHaveCount(5);
  await expect(source).toContainText('رئيسية');
  await expect(screen.getByRole('button','مضافة إلى المعرض',{exact:true})).toBeDisabled();
  await expect(screen.getByRole('button','توليد المشهد',{exact:true})).toHaveCount(0);
  await expect(screen.getByRole('button','إعادة التوليد',{exact:true})).toBeDisabled();
  const scene = screen.getByRole('article','صورة المنتج رقم 5',{exact:true});
  await scene.getByRole('button','تعيين كرئيسية',{exact:true}).tap();
  await expect(scene).toContainText('رئيسية');
  expect(await browser.evaluate(()=>Array.from(document.querySelectorAll('[aria-label="مقارنة صورة القطعة بالمشهد المقترح"] img')).every(img=>getComputedStyle(img).objectFit==='contain'))).toBe(true);
  await browser.evaluate(()=>document.querySelector('[aria-label="مقارنة صورة القطعة بالمشهد المقترح"]')!.scrollIntoView({block:'center'}));
  await app.screenshot('A-scene-button-gallery-and-full-previews');
  await scene.getByRole('button','حذف الصورة 5',{exact:true}).tap();
  await expect(screen.getByText('4 / 5',{exact:true})).toBeVisible();
  await expect(source).toContainText('رئيسية');
  await screen.getByRole('button','إضافة إلى المعرض',{exact:true}).tap();
  await expect(screen.getByRole('article')).toHaveCount(5);
  await expect(source).toContainText('رئيسية');
  await browser.setViewport({width:390,height:844});
  expect(await browser.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await app.screenshot('A-upload-card-mobile');
});
