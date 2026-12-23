import { expect } from 'e2e';

// The «محادثة دعم جديدة» dialog's customer field is a searchable combobox (#166), not a select.
// The dialog opens before its customer list arrives, so the option appears once the list has loaded.
const COMBOBOX_SELECTOR = '[role="combobox"][aria-label="اختر العميل"]';

export const startCustomerCombobox = (startDialog) => startDialog.getByRole('combobox', 'اختر العميل');

export const startCustomerValue = (browser) => browser.evaluate(
  (selector: string) => document.querySelector<HTMLInputElement>(selector)?.value ?? '',
  COMBOBOX_SELECTOR,
);

// Search by email and pick the matching row; the field then shows «name (email)».
export async function chooseStartCustomer(startDialog, browser, email: string) {
  await startCustomerCombobox(startDialog).fill(email);
  await startDialog.getByRole('option').filter({ hasText: email }).tap({ timeout: 15_000 });
  await expect.poll(() => startCustomerValue(browser), { timeout: 10_000 }).toContain(`(${email})`);
}
