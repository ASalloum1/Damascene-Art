import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { waitForEmail } from '../../tests/support/capturedEmails.mjs';

// #380: a staff reply leaves through the store's one email path. The stack keeps the email as a
// file instead of sending it, so this reads what the customer would receive.
test('a staff reply to a review reaches the customer by email', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await screen.getByRole('navigation').getByRole('link', 'التقييمات والمراجعات').tap();
  await screen.getByRole('main').getByRole('group', 'نوع التقييم').getByRole('button', /^تقييمات خدمة المتجر/).tap();
  const review = screen.getByRole('region', 'قائمة المراجعة').getByRole('button').filter({ hasText: 'Very nice customer support.' });
  await expect(review).toBeVisible({ timeout: 10_000 });
  await review.tap();
  await screen.getByRole('article').getByRole('region', 'تواصل خاص').getByRole('button', 'بريد').tap();

  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('الموضوع').fill('شكراً من فريق المتجر #380');
  await dialog.getByLabel('نص الرد').fill('شكراً على تقييمك، يسعدنا أن الخدمة نالت رضاك.');
  await dialog.getByRole('button', 'إرسال الرد').tap();
  await expect(screen.getByText('تم إرسال الرد إلى العميل')).toBeVisible();

  const email = await waitForEmail({ to: 'customer3@example.com', subject: 'شكراً من فريق المتجر #380' });
  expect(email.to).toEqual(['customer3@example.com']);
  expect(email.from_name).toBe('Damascene Art');
  expect(email.html).toContain('dir="rtl"');
  expect(email.html).toContain('شكراً على تقييمك، يسعدنا أن الخدمة نالت رضاك.');

  // The email's links, the store's name and its contact page, open the customer site, not the backend or this panel.
  expect(email.links).toHaveLength(2);
  expect(email.links[1]).toBe(new URL('/contact', email.links[0]).href);
  await browser.goto(email.links[0]);
  await expect(screen.getByRole('button', 'الرئيسية: Damascene Art')).toBeVisible({ timeout: 15_000 });
});
