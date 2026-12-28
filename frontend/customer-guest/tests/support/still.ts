import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';

/** Waits until nothing on the page moves any more, before it is measured or shown. What repeats without an end does not count. */
export const still = (browser: Browser) => browser.evaluate(async () => {
  // Two frames: a change of style begins to move in the next one.
  await new Promise((next) => { requestAnimationFrame(() => requestAnimationFrame(next)); });
  await Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => {})));
});

/** Waits until every picture on the screen has loaded and nothing moves, before a live question looks at the page. */
export async function shown(browser: Browser) {
  await expect.poll(() => browser.evaluate(() => [...document.images].filter((one) => {
    const { top, bottom, width } = one.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < innerHeight && !(one.complete && one.naturalWidth > 0);
  }).map((one) => one.currentSrc || one.src)), { timeout: 15_000 }).toEqual([]);
  await still(browser);
}
