/**
 * True when the control that had the focus is gone or switched off: the browser puts the focus on the page's body, an
 * open dialog takes it on itself, and after a new address the shell gives it to the page (`StaffShell`).
 */
export function focusWasLost() {
  const active = document.activeElement;
  return !active || active === document.body || active.matches('[role="dialog"], [role="alertdialog"], #main-content');
}
