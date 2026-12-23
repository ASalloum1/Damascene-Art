import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from '../tests/support/staffSignIn.ts';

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
  await agent.assert(
    'In the refusal popup, the two reasons appear as side-by-side button shapes without visible radio circles. بلا عيب is highlighted in gold and فيه عيب is neutral. The bottom actions are grouped in a separate pale cream band below the white form.',
    { vision: 'only', timeout: 120_000 },
  );
});
