/**
 * Waits until the last open popup can be measured: its web font is in place and its open animation,
 * which moves and scales every box in it, is over. An endless animation never finishes, so only the
 * finite ones count, and one that is cancelled has stopped moving too.
 */
export const popupAtRest = (browser) => browser.evaluate(async () => {
  await document.fonts.ready;
  const popup = [...document.querySelectorAll('dialog[open], [role="dialog"]')]
    .filter((element) => element.checkVisibility()).at(-1);
  await Promise.allSettled(popup.getAnimations({ subtree: true })
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    .map((animation) => animation.finished));
});
