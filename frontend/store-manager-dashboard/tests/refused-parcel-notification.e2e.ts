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

  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.getByRole('button').filter({ hasText: parcel!.title }).tap();

  await expect(browser).toHaveURL(new RegExp(`/store/returns\\?(?=.*section=parcels)(?=.*open=${refusalId}(?:&|$))`), { timeout: 10_000 });
  const sections = screen.getByRole('main').getByRole('navigation', 'أقسام الإرجاع');
  await expect(sections.getByRole('button', /^طرود المندوب/)).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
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
