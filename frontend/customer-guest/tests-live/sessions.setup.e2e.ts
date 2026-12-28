import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { signInAs } from '../tests/support/account.ts';
import { accountButton, fromAccount } from '../tests/support/header.ts';

test.setup('save a customer session on the round dataset', { sessions: ['customer'] }, async ({ app, screen, session }) => {
  await app.open('/faq');
  await fromAccount(screen, 'تسجيل الدخول');
  await signInAs(screen, 'customer');
  // The customer returns to the page they came from; the account button then carries their name.
  await expect(accountButton(screen)).toBeVisible({ timeout: 15_000 });
  await session.save('customer');
});
