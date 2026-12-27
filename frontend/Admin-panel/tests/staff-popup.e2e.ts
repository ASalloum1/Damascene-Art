import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';
import { LIGHT_POPUP_BANDS, popupBands } from '../../tests/support/staffPopupBands.mjs';

test('the add-user popup separates its title, form and actions', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await screen.getByRole('main').getByRole('button', 'إضافة مستخدم جديد').tap();
  const popup = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await expect(popup.getByLabel('الاسم الأول')).toBeVisible();
  await expect(popup.getByRole('button', 'إضافة المستخدم')).toBeVisible();
  await popupAtRest(browser);
  expect(await browser.evaluate(popupBands)).toEqual(LIGHT_POPUP_BANDS);
  await agent.assert(
    'The open إضافة مستخدم جديد popup is one light surface: its title stands at the top, the form fields follow in groups, and at the very bottom, under the last fields and clearly apart from them, the dark wine-red button إضافة المستخدم and the plain word إلغاء sit side by side. Directly above each of the first two fields its own name stands in dark letters, الاسم الأول above one and اسم العائلة above the other. The title and both buttons are easy to read.',
    { vision: 'only', timeout: 120_000 },
  );
});
