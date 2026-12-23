/**
 * Opening a page from the sidebar moves the focus to that page, so a screen reader says its name
 * and Tab goes on inside it (#179, B24). Closing the menu or an account panel without a choice
 * still gives the focus back to its button. `pages` are three sidebar names.
 */
export async function checkPageFocus({ app, browser, screen, expect }, home, pages) {
  const ring = () => browser.evaluate(() => document.querySelector('main').matches(':focus-visible'));
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open(home);
  const rail = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(rail).toBeVisible({ timeout: 15_000 });
  await expect(main).not.toBeFocused();

  await rail.getByRole('link', pages[0]).tap();
  await expect(main).toBeFocused();
  await expect(main).toHaveAttribute('aria-label', pages[0]);
  expect(await ring()).toBe(false);

  await rail.getByRole('link', pages[1]).focus();
  await browser.keyboard.press('Enter');
  await expect(main).toHaveAttribute('aria-label', pages[1]);
  await expect(main).toBeFocused();

  await browser.setViewport({ width: 390, height: 844 });
  const menu = screen.getByRole('button', 'فتح القائمة');
  await menu.tap();
  await browser.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.tap();
  await screen.getByRole('dialog', 'القائمة الرئيسية').getByRole('link', pages[2]).tap();
  await expect(main).toHaveAttribute('aria-label', pages[2]);
  await expect(main).toBeFocused();

  const account = screen.getByRole('button', 'قائمة الحساب');
  await account.tap();
  await browser.keyboard.press('Escape');
  await expect(account).toBeFocused();
}
