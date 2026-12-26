/** True when the control that had the focus is gone or switched off: the browser puts the focus on the page's body, and an open dialog takes it on itself. */
export function focusWasLost() {
  const active = document.activeElement;
  return !active || active === document.body || active.matches('[role="dialog"], [role="alertdialog"]');
}
