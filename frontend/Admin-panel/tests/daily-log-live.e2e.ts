import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('all sites show distinct sales and return totals above the sales rows', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/daily-log?date=2024-06-11');
  const main = screen.getByRole('main');
  await expect(main.getByText('المبيعات $130')).toBeVisible();
  await agent.assert(
    'In the Arabic daily log with كل المواقع selected, the section header clearly pairs المبيعات with $130 and المرتجعات with $0. The table below shows two distinct sales, $80 online and $50 at Downtown, each aligned with its own location and reference.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the online sale details distinguish product quantity from the order amount', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/daily-log?date=2024-06-11');
  const table = screen.getByRole('table', 'البيع والمرتجعات');
  await table.getByRole('button', 'DA-349-SPLIT').tap();
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  await expect(details).toContainText('DA-349-SPLIT');
  await agent.assert(
    'The open تفاصيل الحركة dialog clearly identifies the online sale DA-349-SPLIT. A quantity of 2 is aligned with Wooden Box and the $80 amount appears on its own labeled line. The title and close button are legible against the header.',
    { vision: 'only', timeout: 120_000 },
  );
});
