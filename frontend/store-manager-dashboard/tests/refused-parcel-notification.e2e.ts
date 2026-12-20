import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/staffShell.ts';

type Notification = { id: number; title: string; link: string | null };

// #194/#301: when the online manager sends a refused parcel back to a branch, that branch's
// manager is notified and the notification opens the branch's courier parcels. The parcels list
// itself is #302's. backend/database/seeders/E2ERefusedOrderSeeder.php refuses one order through
// the real services and sends its parcel back to Downtown, manager1's branch.
test('the branch manager is notified of a refused parcel coming back and opens the courier parcels', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  const notifications: Notification[] = await browser.evaluate(async () =>
    (await (await fetch('/api/store-manager/notifications', { headers: { Accept: 'application/json' } })).json()).data.notifications);
  const parcel = notifications.find((item) => item.link?.startsWith('/store/returns?section=parcels&open='));
  expect(parcel, 'the seeded refusal notified Downtown').toBeTruthy();
  expect(parcel!.title).toMatch(/^طرد مرفوض عند الاستلام \u2066ORD-[^\u2069]+\u2069$/);
  const refusalId = Number(new URLSearchParams(parcel!.link!.split('?')[1]).get('open'));
  expect(refusalId).toBeGreaterThan(0);

  // The desk was already open when this parcel arrived. Leave it out of the initial list
  // and let the notification fetch the up-to-date branch list from the server.
  const url = '**/api/store-manager/refused-parcels';
  await browser.route(url, async (route) => {
    const response = await route.fetch();
    const body = await response.json<{ data: { parcels: Array<{ id: number }> } }>();
    body.data.parcels = body.data.parcels.filter((item) => item.id !== refusalId);
    await route.fulfill({ status: response.status, json: body });
  });
  await app.open('/store/returns?section=parcels');
  const desk = screen.getByRole('main');
  await expect(desk.getByRole('heading', /^طرود مرفوضة عند الاستلام/)).toBeVisible({ timeout: 15_000 });
  const orderNumber = parcel!.title.match(/ORD-[^\u2069]+/)![0];
  await expect(desk.getByText(orderNumber, { exact: true })).toHaveCount(0);
  await browser.unroute(url);

  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.getByRole('button').filter({ hasText: parcel!.title }).tap();

  await expect(browser).toHaveURL(new RegExp(`/store/returns\\?(?=.*section=parcels)(?=.*open=${refusalId}(?:&|$))`), { timeout: 10_000 });
  const sections = screen.getByRole('main').getByRole('navigation', 'أقسام الإرجاع');
  await expect(sections.getByRole('button', /^طرود المندوب/)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect(desk.getByRole('heading', `فحص الطرد ${orderNumber}`)).toBeVisible();
  await app.screenshot('branch-refused-parcel-notification');

  await app.open('/store/notifications');
  const main = screen.getByRole('main');
  await expect(main.getByText(parcel!.title)).toBeVisible();
  await choosePreference(screen, 'اللغة', 'English');
  const number = parcel!.title.split(' ').at(-1)!;
  const title = 'Parcel refused at delivery ' + number;
  const description = `The customer refused order ${number} at delivery. The courier will bring it back to your branch. Receive and inspect it in “Courier parcels”.`;
  await expect(main.getByText(title)).toBeVisible();
  await expect(main.getByText(description)).toBeVisible();
  await screen.getByRole('button', /^Notifications/).tap();
  const englishPanel = screen.getByRole('dialog', 'Notifications panel');
  await expect(englishPanel.getByText(title)).toBeVisible();
  await expect(englishPanel.getByText(description)).toBeVisible();
});
