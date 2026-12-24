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
  const { form, ...bands } = await browser.evaluate(popupBands);
  expect(bands).toEqual(LIGHT_POPUP_BANDS);
  expect([bands.band, 'see-through'], 'the form is lighter than the band').not.toContain(form);
  await agent.assert(
    'In the open إضافة مستخدم جديد popup, a dark navy title bar spans the full width above a white form. The gold button إضافة المستخدم and the plain word إلغاء sit side by side at the bottom of the popup, under the last fields and clearly apart from them. The title, both buttons and the labels above the fields are easy to read.',
    { vision: 'only', timeout: 120_000 },
  );
});
