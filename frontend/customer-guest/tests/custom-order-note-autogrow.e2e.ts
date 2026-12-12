import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { chooseWholesaleRequest, next, pickProduct } from './support/customOrderForm.ts';

// #245 (owner, 12 Dec 2026): prototype form C's «ملاحظتك» box, opened by «أخرى» under
// «ملاحظات على الطلب», starts one line high and grows a line at a time as the customer
// writes, with no inner scrollbar, up to about 8 lines; past that it scrolls. It has no
// resize handle and shrinks back when lines are deleted. The form itself has no such box.

/** The note box's height, its lines, and whether it scrolls inside. */
async function noteBox(browser) {
  return browser.evaluate(async () => {
    await document.fonts.ready;
    const box = document.querySelector('textarea[name="notes"]');
    const style = getComputedStyle(box);
    const px = (value) => Number.parseFloat(value) || 0;
    const chrome = px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
    const height = box.getBoundingClientRect().height;
    // One line's height in the box's font (its line-height may be `normal`): four lines
    // in a block styled like it, over four.
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${style.font};line-height:${style.lineHeight};letter-spacing:${style.letterSpacing}`;
    probe.textContent = 'سطر\nسطر\nسطر\nسطر';
    box.parentElement.append(probe);
    const line = probe.getBoundingClientRect().height / 4;
    probe.remove();
    return {
      height: Math.round(height * 100) / 100,
      line: Math.round(line * 100) / 100,
      lines: Math.round(((height - chrome) / line) * 100) / 100,
      scrolls: box.scrollHeight > box.clientHeight + 1,
      overflowY: style.overflowY,
      resize: style.resize,
    };
  });
}

const lines = (count: number) => Array.from({ length: count }, (_, i) => `سطر ${i + 1}`).join('\n');

test('prototype form C: the «ملاحظتك» box grows with its lines up to 8, then scrolls', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/custom-order?variant=C');
  const main = screen.getByRole('main');
  await chooseWholesaleRequest(main);
  // Prototype C ignores a press on the step for a moment after it opens.
  await new Promise((resolve) => { setTimeout(resolve, 800); });
  await pickProduct(screen, main, 1, 'مرآة فسيفساء');
  await next(main, 'الجهة والتسليم');
  await main.getByRole('group', 'ملاحظات على الطلب').getByLabel('أخرى').tap();
  const note = main.getByLabel('ملاحظتك');
  await expect(note).toBeVisible();

  const empty = await noteBox(browser);
  console.log('empty:', JSON.stringify(empty));
  expect(Math.abs(empty.lines - 1)).toBeLessThanOrEqual(0.1);
  expect(empty.resize).toBe('none');
  expect(empty.scrolls).toBe(false);

  await note.fill(lines(3));
  const three = await noteBox(browser);
  console.log('3 lines:', JSON.stringify(three));
  expect(Math.abs(three.lines - 3)).toBeLessThanOrEqual(0.1);
  expect(three.scrolls).toBe(false);
  expect(three.overflowY).not.toBe('scroll');

  await note.fill(lines(12));
  const twelve = await noteBox(browser);
  console.log('12 lines:', JSON.stringify(twelve));
  expect(Math.abs(twelve.lines - 8)).toBeLessThanOrEqual(0.1);
  expect(twelve.scrolls).toBe(true);
  expect(twelve.overflowY).toBe('auto');

  await note.fill(lines(2));
  const two = await noteBox(browser);
  console.log('back to 2 lines:', JSON.stringify(two));
  expect(Math.abs(two.lines - 2)).toBeLessThanOrEqual(0.1);
  expect(two.scrolls).toBe(false);

  await note.fill('');
  const cleared = await noteBox(browser);
  console.log('cleared:', JSON.stringify(cleared));
  expect(Math.abs(cleared.height - empty.height)).toBeLessThanOrEqual(1);
});
