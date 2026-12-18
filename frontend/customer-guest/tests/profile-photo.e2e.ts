import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { toast } from './support/toast.ts';

// Real-size photos are 5 MB each; remove them when the test ends.
afterEach(removeRealSizePhotos);

// #253: the «حسابي» profile photo, the owner's pick of the photo-and-menu control with the
// camera badge. Photos go through the real backend at the largest size its rule accepts
// (ProfilePhotoService::MAX_KILOBYTES), above PHP's 2 MB default.
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(5120);
const PHOTO_ROUTE = '**/api/customers/profile/photo';

/** The decoded sizes and sources of the profile photo on «حسابي» and in the header. */
function shownPhotos(browser) {
  return browser.evaluate(() => {
    const read = (selector: string) => {
      const image = document.querySelector<HTMLImageElement>(selector);
      return image ? { src: image.currentSrc || image.src, width: image.naturalWidth } : null;
    };
    return {
      account: read('main [data-profile-photo] img'),
      header: read('header [aria-controls="header-b-account-menu"] img'),
    };
  });
}

test('a customer uploads, replaces and removes a profile photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  const trigger = main.getByRole('button', 'تغيير الصورة');
  const menu = main.getByRole('menu', 'خيارات صورة الحساب');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/account');
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  // The button stays inactive until the profile and its photo limits load.
  await expect(trigger).not.toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  expect(await shownPhotos(browser)).toEqual({ account: null, header: null });

  // The menu button pattern: Enter opens on the first item, arrows move, Escape closes back to the button.
  await trigger.focus();
  await trigger.press('Enter');
  await expect(menu.getByRole('menuitem', 'رفع صورة')).toBeFocused();
  await expect(menu.getByRole('menuitem', 'إزالة الصورة')).toHaveCount(0);
  await menu.getByRole('menuitem', 'رفع صورة').press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  const first = realSizePhoto(SOURCE, 'profile-photo-first.png', MAX_PHOTO_BYTES);
  await trigger.tap();
  const [uploaded] = await Promise.all([
    browser.waitForResponse(PHOTO_ROUTE, { timeout: 60_000 }),
    menu.getByRole('menuitem', 'رفع صورة').setInputFiles(first),
  ]);
  expect(uploaded.status).toBe(200);
  await expect(toast(screen, 'تم تحديث صورة الحساب.')).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => {
    const { account, header: inHeader } = await shownPhotos(browser);
    return [account?.width ?? 0, inHeader?.width ?? 0].every((width) => width > 0);
  }, { timeout: 10_000 }).toBe(true);
  const firstSrc = (await shownPhotos(browser)).account?.src;

  // With two items: ArrowUp opens on the last one, ArrowDown wraps to the first and moves on.
  const replace = menu.getByRole('menuitem', 'استبدال الصورة');
  const remove = menu.getByRole('menuitem', 'إزالة الصورة');
  await trigger.focus();
  await trigger.press('ArrowUp');
  await expect(remove).toBeFocused();
  await remove.press('ArrowDown');
  await expect(replace).toBeFocused();
  await replace.press('ArrowDown');
  await expect(remove).toBeFocused();
  await remove.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  const second = realSizePhoto(SOURCE, 'profile-photo-second.png', MAX_PHOTO_BYTES);
  await trigger.tap();
  await expect(remove).toBeVisible();
  const [replaced] = await Promise.all([
    browser.waitForResponse(PHOTO_ROUTE, { timeout: 60_000 }),
    replace.setInputFiles(second),
  ]);
  expect(replaced.status).toBe(200);
  await expect.poll(async () => {
    const { account, header: inHeader } = await shownPhotos(browser);
    return Boolean(account && inHeader && account.src !== firstSrc && inHeader.src === account.src
      && account.width > 0 && inHeader.width > 0);
  }, { timeout: 10_000 }).toBe(true);

  await browser.reload();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await shownPhotos(browser)).account?.width ?? 0, { timeout: 10_000 }).toBeGreaterThan(0);

  await trigger.tap();
  const [removed] = await Promise.all([
    browser.waitForResponse(PHOTO_ROUTE, { timeout: 30_000 }),
    remove.tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(toast(screen, 'أُزيلت صورة الحساب.')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => shownPhotos(browser), { timeout: 10_000 }).toEqual({ account: null, header: null });
  await expect(trigger).toBeFocused();
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
});
