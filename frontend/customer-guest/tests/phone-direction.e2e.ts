import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { STORE_CONTACT } from '../src/lib/contact';

// Owner, 12 Dec 2026 (11هـ): in the Arabic storefront a phone number reads left to right.
// In a right-to-left line the bidi algorithm moves a leading «+» to the far side and puts
// the digit groups in reverse order («+963 11 000 1234» shows as «1234 000 11 963+»).
// The check measures where the browser draws the «+» and the last digit, and reads the
// computed direction of every phone field.

type Placement = { text: string; plusLeftOfLastDigit: boolean };

/** Each text run on the page holding «+963», with whether its «+» is drawn left of its last digit. */
async function phonePlacements(browser: Browser): Promise<Placement[]> {
  return browser.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found: { text: string; plusLeftOfLastDigit: boolean }[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      const match = /\+963[\d\s()X-]*[\dX]/.exec(text);
      if (!match) continue;
      const box = (index: number) => {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        return range.getBoundingClientRect();
      };
      const plus = box(match.index);
      const last = box(match.index + match[0].length - 1);
      if (!plus.width || !last.width) continue; // not rendered
      found.push({ text: match[0], plusLeftOfLastDigit: plus.left < last.left });
    }
    return found;
  });
}

/** The computed `direction` of every visible `tel` field. */
async function telDirections(browser: Browser): Promise<string[]> {
  return browser.evaluate(() => [...document.querySelectorAll('input[type="tel"]')]
    .filter((input) => (input as HTMLElement).offsetParent !== null)
    .map((input) => getComputedStyle(input).direction));
}

test('the contact page and the footer show phone numbers left to right in Arabic', async ({ app, browser, screen }) => {
  await app.open('/contact');
  await expect(screen.getByRole('main').getByText(STORE_CONTACT.phone.text)).toBeVisible({ timeout: 10_000 });

  const placements = await phonePlacements(browser);
  // The phone and WhatsApp numbers of the page, and the footer's.
  expect(placements.length).toBeGreaterThanOrEqual(3);
  for (const placement of placements) expect(placement).toEqual({ text: placement.text, plusLeftOfLastDigit: true });
});

test('the registration phone field reads left to right in Arabic', async ({ app, browser, screen }) => {
  await app.open('/register');
  await expect(screen.getByRole('main').getByLabel('رقم الهاتف')).toBeVisible({ timeout: 10_000 });

  expect(await telDirections(browser)).toEqual(['ltr']);
});

test('the account phone field reads left to right in Arabic', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/account');
  const main = screen.getByRole('main');
  await main.getByRole('button', 'تعديل رقم الهاتف').tap();
  await expect(main.getByLabel(/^الهاتف/)).toBeVisible({ timeout: 10_000 });

  expect(await telDirections(browser)).toEqual(['ltr']);
});
