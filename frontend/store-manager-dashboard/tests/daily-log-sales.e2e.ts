import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/staffShell.ts';

test('branch sale at Damascus midnight, invoice keyboard access and scoped search', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/daily-log?date=2024-06-11&section=requests&store_id=2');
  const main = screen.getByRole('main');
  // The account button at the top says which branch this is (#404).
  await expect(screen.getByRole('button', 'قائمة الحساب')).toContainText('Damascene Art Downtown');
  await expect(main.getByRole('combobox')).toHaveCount(0);
  await expect(main.getByRole('button', /اللغة|المظهر|تحديث|الطلبات المخصصة/)).toHaveCount(0);
  await expect(main.getByRole('tab', /^البيع والمرتجعات/)).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByText('المبيعات $50')).toBeVisible();
  const table = main.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('12:00 ص');
  await expect(table).toContainText('3 قطع');
  await expect(table.getByRole('button', 'عرض صور المنتج')).toHaveCount(0);
  await expect(table).not.toContainText('DA-349');
  const search = main.getByRole('searchbox');
  await search.fill('بيع حضوري');
  await expect(table).toContainText('Mosaic Mirror +1 منتج آخر');
  await expect(table).not.toContainText('Wooden Box');
  await search.fill('wooden');
  const invoice = table.getByRole('button', /^POS-\d+$/);
  await invoice.press('Enter');
  const dialog = screen.getByTestId('entry-panel');
  await expect(dialog.getByRole('heading', /^بيع حضوري POS-\d+$/)).toBeVisible();
  await expect(dialog).toContainText('Damascene Art Downtown');
  // The whole sale with the till's own prices.
  const line = (product: string) => dialog.getByRole('row').filter({ hasText: product });
  await expect(line('Mosaic Mirror').getByRole('cell')).toHaveText(['1', '$30', '$30']);
  await expect(line('Wooden Box').getByRole('cell')).toHaveText(['2', '$10', '$20']);
  await expect(line('Wooden Box').getByRole('button')).toHaveCount(0);
  await expect(dialog).toContainText('$50');
  await expect(dialog).toContainText('المنفّذ');
  const picture = dialog.getByRole('button', 'عرض صور المنتج');
  await expect(picture).toHaveCount(1);
  await picture.tap();
  const lightbox = screen.getByRole('dialog', 'Mosaic Mirror');
  await expect(lightbox.getByRole('heading', 'Mosaic Mirror')).toBeVisible();
  await expect(lightbox.getByRole('img', 'Mosaic Mirror')).toBeVisible();
  if (await lightbox.getByRole('group', 'صور المعرض').count()) {
    await lightbox.getByRole('button', 'الصورة التالية').tap();
    await expect(lightbox.getByRole('button', 'عرض الصورة 2')).toHaveAttribute('aria-pressed', 'true');
  }
  await lightbox.getByRole('button', 'إغلاق المعاينة').tap();
  await expect(lightbox).toHaveCount(0);
  await expect(picture).toBeFocused();
  await browser.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(search).toHaveValue('wooden');
  await expect(invoice).toBeFocused();
  await main.getByRole('tab', /^النقل بين المتاجر/).tap();
  await expect(main.getByRole('status')).toContainText('لا حركات في هذا القسم');
  await expect(browser).toHaveURL(/section=transfers/);
  await main.getByRole('tab', /^البيع والمرتجعات/).tap();
  await expect(search).toHaveValue('');
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByRole('table', 'Sales and returns')).toContainText('$50');
  await expect(main.getByRole('table', 'Sales and returns')).toContainText('Mosaic Mirror +1 more product');
  await expect(main.getByRole('region', 'Daily log')).toHaveAttribute('dir', 'ltr');
});

test('online manager sees only online sales on the correct side of midnight', { session: 'online-manager' }, async ({ app, screen }) => {
  await app.open('/store/daily-log?date=2024-06-10&section=sales');
  const main = screen.getByRole('main');
  await expect(screen.getByRole('button', 'قائمة الحساب')).toContainText('مدير متجر إلكتروني');
  await expect(main.getByRole('tablist', 'قسم السجل اليومي').getByRole('tab')).toHaveCount(4);
  await expect(main.getByRole('combobox')).toHaveCount(0);
  const table = main.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('11:59 م');
  await expect(table).toContainText('DA-349-EARLY');
  // One step forward is one press.
  await expect(main.getByLabel('التاريخ')).toHaveValue('10/06/2024');
  await main.getByRole('button', 'اليوم التالي').tap();
  await expect(main.getByLabel('التاريخ')).toHaveValue('11/06/2024');
  await expect(table).toContainText('DA-349-SPLIT');
  await expect(table).toContainText('12:01 ص');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(main.getByText('المبيعات $80')).toBeVisible();
  await expect(table).not.toContainText('POS-');
});

test('a past sale prints the receipt of the till, and nothing else', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/daily-log?date=2024-06-11');
  const invoice = screen.getByRole('main').getByRole('table').getByRole('button', /^POS-\d+$/);
  const number = (await invoice.textContent())!;
  await invoice.tap();
  await screen.getByTestId('entry-panel').getByRole('button', 'طباعة الفاتورة').waitFor();
  // What the printer gets when the button calls it: the print rules on, the screen's own rules off.
  await browser.evaluate(() => {
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]);
      for (const rule of rules) {
        if (!(rule instanceof CSSMediaRule)) continue;
        if (rule.media.mediaText === 'print') rule.media.mediaText = 'all';
        else if (rule.media.mediaText === 'screen') rule.media.mediaText = 'not all';
      }
      const receipt = document.querySelector<HTMLElement>('[aria-label="فاتورة البيع المؤكد"]')!;
      const page = rules.concat([...document.styleSheets].flatMap((sheet) => [...sheet.cssRules])).find((rule) => rule instanceof CSSPageRule) as CSSPageRule;
      const [pageWidth, pageHeight] = page.style.getPropertyValue('size').split(' ').map(Number.parseFloat);
      document.body.dataset.printed = JSON.stringify({
        pageWidth, spare: Math.floor(pageHeight - document.body.getBoundingClientRect().height * 25.4 / 96),
        text: receipt.innerText, onlyReceipt: document.body.innerText.trim() === receipt.innerText.trim(),
      });
    };
  });
  await screen.getByTestId('entry-panel').getByRole('button', 'طباعة الفاتورة').tap();
  const { text, ...paper } = JSON.parse(await browser.evaluate(() => document.body.dataset.printed!));
  expect(paper).toEqual({ pageWidth: 80, spare: 0, onlyReceipt: true });
  for (const part of [number, 'Damascene Art Downtown', 'Downtown Damascus', '0112220404', 'Mosaic Mirror', '1 × $30', 'Wooden Box', '2 × $10', '$50']) expect(text).toContain(part);
  // It says that it is a copy, right under the number (owner, 2026-12-27).
  expect(text).toMatch(new RegExp(`رقم ${number}\\s+نسخة\\s`));
});
