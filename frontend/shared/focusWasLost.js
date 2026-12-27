/**
 * True when the control that had the focus is gone or switched off: the browser puts the focus on the page's body, an
 * open dialog takes it on itself, and after a new address the shell gives it to the page (`StaffShell`).
 */
export function focusWasLost() {
  const active = document.activeElement;
  return !active || active === document.body || active.matches('[role="dialog"], [role="alertdialog"], #main-content');
}

/**
 * Gives the focus to `find()` once an answer has been drawn and the pressed control is gone with it. React can draw
 * later than the next frame, so this looks again for a third of a second. Whoever moved the focus meanwhile keeps it.
 * @param {() => HTMLElement | null | undefined} find
 * @param {FocusOptions} [options]
 */
export function returnFocus(find, options, frames = 20) {
  requestAnimationFrame(() => {
    const target = focusWasLost() ? find() : null;
    if (target) {
      target.focus(options);
      target.select?.();
    } else if (frames > 1) {
      returnFocus(find, options, frames - 1);
    }
  });
}
