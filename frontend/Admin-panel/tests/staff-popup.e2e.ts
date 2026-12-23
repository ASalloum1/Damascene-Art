import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('the add-user popup separates its title, form and actions', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await screen.getByRole('main').getByRole('button', 'إضافة مستخدم جديد').tap();
  const popup = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await expect(popup.getByLabel('الاسم الأول')).toBeVisible();
  await expect(popup.getByRole('button', 'إضافة المستخدم')).toBeVisible();
  await agent.assert(
    'In the open إضافة مستخدم جديد popup, a dark navy title bar spans the full width above a white form body. The action buttons sit together in a separate full-width pale cream footer band, visibly distinct from the white form.',
    { vision: 'only', timeout: 120_000 },
  );
});
