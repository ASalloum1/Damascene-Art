import type { Browser } from '@e2e-dev/web';

/** Waits until nothing on the page moves any more, before it is measured or shown. What repeats without an end does not count. */
export const still = (browser: Browser) => browser.evaluate(async () => {
  // Two frames: a change of style begins to move in the next one.
  await new Promise((next) => { requestAnimationFrame(() => requestAnimationFrame(next)); });
  await Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => {})));
});
