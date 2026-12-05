import type { Page } from 'playwright-core';

// In-page staff API calls (fetch login, then API checks) need a same-origin
// document that runs no app code. The staff login page is not one: it checks
// the session after its lazy form mounts and again on focus or visibility
// changes, and once a fetch login has signed the context in it redirects to
// that role's home, destroying the running page.evaluate.
export async function openStaffApiPage(page: Page, origin: string) {
  const url = `${origin}/store/favicon.svg`;
  const response = await page.goto(url);
  if (!response?.ok()) throw new Error(`openStaffApiPage: ${url} answered ${response?.status() ?? 'nothing'}`);
}
