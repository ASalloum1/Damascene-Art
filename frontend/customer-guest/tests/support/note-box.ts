import type { Browser } from '@e2e-dev/web';

/**
 * The height of the note box called `name`, its lines, and whether it scrolls inside. `word`
 * is one of the page's language: another alphabet can bring a font with taller lines.
 */
export function noteBox(browser: Browser, name: string, word = 'سطر') {
  return browser.evaluate(async ([field, sample]: [string, string]) => {
    await document.fonts.ready;
    const box = document.querySelector<HTMLTextAreaElement>(`textarea[name="${field}"]`)!;
    const style = getComputedStyle(box);
    const px = (value: string) => Number.parseFloat(value) || 0;
    const chrome = px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
    const height = box.getBoundingClientRect().height;
    // One line's height in the box's font (its line-height may be `normal`): four lines
    // in a block styled like it, over four.
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${style.font};line-height:${style.lineHeight};letter-spacing:${style.letterSpacing}`;
    probe.textContent = Array(4).fill(sample).join('\n');
    box.parentElement!.append(probe);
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
  }, [name, word]);
}

/** A note of `count` short lines. */
export const lines = (count: number, word = 'سطر') => Array.from({ length: count }, (_, i) => `${word} ${i + 1}`).join('\n');
