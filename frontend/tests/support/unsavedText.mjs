/** How many forms on the page say they hold typed text that is not saved. Leaving the page asks while there is one. */
export function unsavedForms(browser) {
  return browser.evaluate(() => document.querySelectorAll('[data-edited=true]').length);
}
