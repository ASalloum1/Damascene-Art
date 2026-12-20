import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('the refusal popup highlights the chosen reason above the actions', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/orders?tab=orders&open=refuse');
  const popup = screen.getByRole('dialog', /^رفض عند الاستلام/);
  const choice = popup.getByRole('radio', 'بلا عيب');
  await choice.tap();
  await expect(choice).toBeChecked();
  await expect(popup.getByText('يدفع الزبون أجرة الشحن للمندوب', { exact: false })).toBeVisible();
  await agent.assert(
    'In the refusal popup, the two reasons appear as side-by-side button shapes without visible radio circles. بلا عيب is highlighted in gold and فيه عيب is neutral. The bottom actions are grouped in a separate pale cream band below the white form.',
    { vision: 'only', timeout: 120_000 },
  );
});
