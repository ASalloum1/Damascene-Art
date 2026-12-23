/** How many forms on the page say they hold typed text that is not saved. Leaving the page asks while there is one. */
export function unsavedForms(browser) {
  return browser.evaluate(() => document.querySelectorAll('[data-edited=true]').length);
}

/** Answers the question that closing a form with typed text asks: throw the text away. */
export function discardTyped(screen, english = false) {
  return screen
    .getByRole('dialog', english ? 'Unsaved changes' : 'تغييرات غير محفوظة')
    .getByRole('button', english ? 'Discard changes' : 'تجاهل التغييرات')
    .tap();
}
