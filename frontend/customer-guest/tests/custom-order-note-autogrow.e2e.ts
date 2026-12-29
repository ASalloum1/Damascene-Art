import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { chooseWholesaleRequest, next, pickProduct } from './support/customOrderForm.ts';
import { lines, noteBox } from './support/note-box.ts';

// #245 (owner, 12 Dec 2026): the «ملاحظتك» box of a wholesale request, opened by «أخرى» under «ملاحظات على الطلب»,
// grows a line at a time as the customer writes, with no inner scrollbar, up to a height that still leaves room for the
// button; past that it scrolls. It has no resize handle and shrinks back when lines are deleted.

test('the «ملاحظتك» box grows with its lines, scrolls once it is high, and shrinks back', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/custom-order');
  const main = screen.getByRole('main');
  await chooseWholesaleRequest(main);
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await next(main, 'الجهة والتسليم');
  await main.getByLabel('اسم الجهة').fill('فندق الياسمين');
  await main.getByLabel('نوع الجهة').selectOption({ value: 'hotel' });
  await main.getByLabel('رقم الهاتف للتواصل').fill('0944123456');
  await main.getByLabel('مدينة التسليم').fill('دمشق');
  await next(main, 'الميزانية والملاحظات');
  await main.getByRole('group', /^ملاحظات على الطلب/).getByLabel('أخرى').check();
  const note = main.getByRole('textbox', /^ملاحظتك/);
  await expect(note).toBeVisible();

  const empty = await noteBox(browser, 'notes');
  expect(empty.resize).toBe('none');
  expect(empty.scrolls).toBe(false);
  const starts = Math.round(empty.lines);

  // Two lines more than it starts with: two lines higher, and nothing to scroll.
  await note.fill(lines(starts + 2));
  const more = await noteBox(browser, 'notes');
  expect(Math.abs(more.height - empty.height - 2 * more.line)).toBeLessThanOrEqual(more.line * 0.2);
  expect(more.scrolls).toBe(false);

  await note.fill(lines(60));
  const most = await noteBox(browser, 'notes');
  expect(most.scrolls).toBe(true);
  expect(most.height).toBeLessThan(900 * 0.75);

  await note.fill(lines(starts + 1));
  const less = await noteBox(browser, 'notes');
  expect(Math.abs(less.height - empty.height - less.line)).toBeLessThanOrEqual(less.line * 0.2);
  expect(less.scrolls).toBe(false);

  await note.fill('');
  expect(Math.abs((await noteBox(browser, 'notes')).height - empty.height)).toBeLessThanOrEqual(1);
});
