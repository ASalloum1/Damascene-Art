import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { discardTyped } from '../../tests/support/unsavedText.mjs';

// #404: the quick search opens pages and records from anywhere, and only what the role already has.
const searchOf = (screen) => screen.getByTestId('quick-search');
const fieldOf = (screen) => searchOf(screen).getByRole('combobox', 'بحث سريع');

async function openHome(app, screen) {
  await app.open('/');
  await expect(screen.getByRole('main').getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
}

test('Ctrl+K finds a customer by email and opens that customer, then offers it again', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  await browser.keyboard.press('Control+K');
  await expect(fieldOf(screen)).toBeFocused();
  await fieldOf(screen).fill('customer1@example.com');
  const customer = searchOf(screen).getByTestId(/^quick-result-customer-/);
  await expect(customer).toHaveCount(1);
  await expect(customer).toContainText('customer1@example.com');
  await fieldOf(screen).press('Enter');

  await expect(searchOf(screen)).toHaveCount(0);
  // The customer's own panel opens over the list of the customers.
  await expect(browser).toHaveURL(/\/users\?role=customers&user=\d+$/);
  await expect(screen.getByTestId('account-panel')).toContainText('customer1@example.com', { timeout: 15_000 });

  await screen.getByTestId('account-panel').getByRole('button', /^إغلاق$/).tap();
  await expect(screen.getByTestId('account-panel')).toHaveCount(0);
  await screen.getByTestId('quick-search-open').tap();
  await expect(fieldOf(screen)).toHaveValue('');
  await expect(searchOf(screen).getByRole('group', 'فتحتها مؤخراً').getByTestId(/^quick-result-customer-/)).toBeVisible();
});

test('the search opens a page by its name and closes without a trace on Escape', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  const opener = screen.getByTestId('quick-search-open');
  await opener.tap();
  await fieldOf(screen).press('Escape');
  await expect(searchOf(screen)).toHaveCount(0);
  await expect(opener).toBeFocused();

  await opener.tap();
  await fieldOf(screen).fill('الكوبونات');
  await expect(searchOf(screen).getByTestId('quick-result-page-coupons')).toBeVisible();
  await fieldOf(screen).press('Enter');
  await expect(browser).toHaveURL(/\/coupons$/);
  await expect(screen.getByRole('main').getByRole('heading', 'الكوبونات', { level: 1 })).toBeVisible();
});

test('leaving for a result asks before typed text is lost', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  const task = screen.getByRole('main').getByTestId('dashboard-task-settlements_with_shortfalls').filter({ hasText: 'BS-0002' });
  await task.getByTestId(/^dashboard-task-item-/).tap();
  await task.getByLabel(/^لن يصل، والسبب/).fill('ثبت النقص');
  await browser.keyboard.press('Control+K');
  await fieldOf(screen).fill('التصنيفات');
  await expect(searchOf(screen).getByTestId('quick-result-page-categories')).toBeVisible();
  await fieldOf(screen).press('Enter');
  await discardTyped(screen);
  await expect(browser).toHaveURL(/\/categories$/);
});
