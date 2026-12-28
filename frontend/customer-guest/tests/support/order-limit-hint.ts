import { expect, type Locator } from 'e2e';

const question = /تحتاج أكثر من|Need more than/;

/** `text` as it is read. The number in it stands between two marks that nobody sees (src/orders/checkoutWords.ts). */
export async function expectLimitHint(scope: Locator, text: string) {
  const [before, after] = text.split(/\d+/), number = /\d+/.exec(text)?.[0];
  await expect(scope.getByText(question)).toHaveCount(1);
  await expect(scope.getByText(question)).toContainText(number ? `${before}\u2068${number}\u2069${after}` : text);
  const contact = scope.getByText(question).getByRole('link', /^(تواصل معنا|Contact us)$/);
  await expect(contact).toBeVisible();
  await expect(contact).toHaveAttribute('href', /^\/contact\?product=[1-9]\d*$/);
  await expect(scope.getByRole('link', /طلب جملة|wholesale/i)).toHaveCount(0);
  return contact;
}

export async function expectNoLimitHint(scope: Locator) {
  await expect(scope.getByText(question)).toHaveCount(0);
  await expect(scope.getByRole('link', /طلب جملة|wholesale/i)).toHaveCount(0);
}
