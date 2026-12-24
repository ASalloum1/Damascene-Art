import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from '../tests/support/staffSignIn.ts';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';
import { LIGHT_POPUP_BANDS, popupBands } from '../../tests/support/staffPopupBands.mjs';

test('the receipt distinguishes the agreed price from the empty courier payment', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/orders?tab=returns&section=parcels');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', /^طرود مرفوضة عند الاستلام/)).toBeVisible();
  const list = await browserApi(browser, '/api/online-manager/refused-parcels');
  const vase = list.payload.data.parcels.find(row => row.units[0].product_name === 'Online Parcel Vase');
  const parcel = main.getByRole('article').filter({ hasText: vase.order_number });
  await parcel.getByRole('button', 'استلام وفحص').tap();
  await expect(main.getByRole('heading', /^فحص الطرد /)).toBeVisible();
  await agent.assert(
    'In the Arabic receipt summary, the agreed delivery price $12.50 reads as a reference beside a separate empty courier payment field. The payment label, price, input and receipt button are legible, with no overlapping or clipped text.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the refusal popup highlights the chosen reason above the actions', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/orders?tab=orders&open=refuse');
  const popup = screen.getByRole('dialog', /^رفض عند الاستلام/);
  const choice = popup.getByRole('radio', 'بلا عيب');
  await choice.tap();
  await expect(choice).toBeChecked();
  await expect(popup.getByText('يدفع العميل أجرة الشحن للمندوب', { exact: false })).toBeVisible();
  await popupAtRest(browser);
  const { form, ...bands } = await browser.evaluate(popupBands);
  expect(bands).toEqual(LIGHT_POPUP_BANDS);
  expect([bands.band, 'see-through'], 'the form is lighter than the band').not.toContain(form);
  await agent.assert(
    'In the refusal popup, the two reasons appear as side-by-side button shapes without radio circles. بلا عيب is filled gold and فيه عيب is not. The two buttons تراجع and تسجيل الرفض sit side by side at the bottom of the popup, under the note field and clearly apart from it.',
    { vision: 'only', timeout: 120_000 },
  );
});
