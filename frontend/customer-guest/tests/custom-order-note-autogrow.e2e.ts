import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { chooseWholesaleRequest, next, pickProduct } from './support/customOrderForm.ts';
import { lines, noteBox } from './support/note-box.ts';

// #245 (owner, 12 Dec 2026, ported from the approved prototype form C at 98790447): the
// wholesale form's «ملاحظتك» box, opened by «أخرى» under «ملاحظات على الطلب», starts one
// line high and grows a line at a time as the customer writes, with no inner scrollbar, up
// to about 8 lines; past that it scrolls. It has no resize handle and shrinks back when
// lines are deleted.

test('the «ملاحظتك» box grows with its lines up to 8, then scrolls', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/custom-order');
  const main = screen.getByRole('main');
  await chooseWholesaleRequest(main);
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await next(main, 'الجهة والتسليم');
  await main.getByRole('group', 'ملاحظات على الطلب').getByLabel('أخرى').tap();
  const note = main.getByLabel('ملاحظتك');
  await expect(note).toBeVisible();

  const empty = await noteBox(browser, 'notes');
  console.log('empty:', JSON.stringify(empty));
  expect(Math.abs(empty.lines - 1)).toBeLessThanOrEqual(0.1);
  expect(empty.resize).toBe('none');
  expect(empty.scrolls).toBe(false);

  await note.fill(lines(3));
  const three = await noteBox(browser, 'notes');
  console.log('3 lines:', JSON.stringify(three));
  expect(Math.abs(three.lines - 3)).toBeLessThanOrEqual(0.1);
  expect(three.scrolls).toBe(false);
  expect(three.overflowY).not.toBe('scroll');

  await note.fill(lines(12));
  const twelve = await noteBox(browser, 'notes');
  console.log('12 lines:', JSON.stringify(twelve));
  expect(Math.abs(twelve.lines - 8)).toBeLessThanOrEqual(0.1);
  expect(twelve.scrolls).toBe(true);
  expect(twelve.overflowY).toBe('auto');

  await note.fill(lines(2));
  const two = await noteBox(browser, 'notes');
  console.log('back to 2 lines:', JSON.stringify(two));
  expect(Math.abs(two.lines - 2)).toBeLessThanOrEqual(0.1);
  expect(two.scrolls).toBe(false);

  await note.fill('');
  const cleared = await noteBox(browser, 'notes');
  console.log('cleared:', JSON.stringify(cleared));
  expect(Math.abs(cleared.height - empty.height)).toBeLessThanOrEqual(1);
});
