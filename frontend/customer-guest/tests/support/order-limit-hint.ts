import { expect, type Locator } from 'e2e';

const question = /تحتاج أكثر من|Need more than/;

export async function expectLimitHint(scope: Locator, text: string) {
  const hint = scope.getByRole('status').filter({ hasText: question });
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveText(text);
  await expect(hint.getByRole('link')).toHaveCount(1);
  const contact = hint.getByRole('link', /^(تواصل معنا|Contact us)$/);
  await expect(contact).toBeVisible();
  await expect(contact).toHaveAttribute('href', /^\/contact\?product=[1-9]\d*$/);
  await expect(scope.getByRole('link', /طلب جملة|wholesale/i)).toHaveCount(0);
  return contact;
}

export async function expectNoLimitHint(scope: Locator) {
  await expect(scope.getByText(question)).toHaveCount(0);
  await expect(scope.getByRole('link', /طلب جملة|wholesale/i)).toHaveCount(0);
}
