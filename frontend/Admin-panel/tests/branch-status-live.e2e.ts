import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { popupAtRest } from '../../tests/support/popupAtRest.mjs';
import { pressInRowMenu } from './support/rowMenu.ts';

test('the branch warning and both choices fit on a phone', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/stores');
  const row = screen.getByRole('row').filter({ hasText: 'نشط' }).first();
  await pressInRowMenu(screen, row, 'تعطيل المتجر');
  const question = screen.getByRole('dialog', 'تعطيل المتجر');
  await expect(question).toContainText('بدء نقل بضاعته');
  await popupAtRest(browser);
  await agent.assert(
    'The Arabic confirmation about disabling a store fits on the phone. The entire consequence for sales, transfers, expenses and proposals is legible above the buttons. Disable and cancel are visually distinct and neither is cut off.',
    { vision: 'only', timeout: 120_000 },
  );
});
