import { afterEach, test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { accountButton } from './support/header.ts';
import { toast } from './support/toast.ts';

// Real-size photos are 5 MB each; remove them when the test ends.
afterEach(removeRealSizePhotos);

// #253: the customer's own photo on «حسابي» (src/home/Details.tsx). Photos go through the real backend at the
// largest size its rule accepts (ProfilePhotoService::MAX_KILOBYTES), above PHP's 2 MB default.
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(5120);
const PHOTO_ROUTE = '**/api/customers/profile/photo';

/** The decoded sizes and sources of the profile photo on «حسابي» and in the header. */
function shownPhotos(browser: Browser) {
  return browser.evaluate(() => {
    const read = (selector: string) => {
      const image = document.querySelector<HTMLImageElement>(selector);
      return image ? { src: image.currentSrc || image.src, width: image.naturalWidth } : null;
    };
    return { account: read('main .hm-photo img'), header: read('header .hr-account img.face') };
  });
}

test('a customer uploads, replaces and removes a profile photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const add = main.getByRole('button', 'إضافة صورة'), replace = main.getByRole('button', 'تبديل الصورة'), remove = main.getByRole('button', 'إزالة الصورة');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/account');
  await expect(add).toBeVisible({ timeout: 10_000 });
  // The button stays inactive until the profile and its photo limits load.
  await expect(add).not.toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  expect(await shownPhotos(browser)).toEqual({ account: null, header: null });
  await expect(remove).toHaveCount(0);

  const first = realSizePhoto(SOURCE, 'profile-photo-first.png', MAX_PHOTO_BYTES);
  const [uploaded] = await Promise.all([
    browser.waitForResponse(PHOTO_ROUTE, { timeout: 60_000 }),
    add.setInputFiles(first),
  ]);
  expect(uploaded.status).toBe(200);
  await expect(toast(screen, 'تم تحديث صورة الحساب.')).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => {
    const { account, header: inHeader } = await shownPhotos(browser);
    return [account?.width ?? 0, inHeader?.width ?? 0].every((width) => width > 0);
  }, { timeout: 10_000 }).toBe(true);
  const firstSrc = (await shownPhotos(browser)).account?.src;

  const second = realSizePhoto(SOURCE, 'profile-photo-second.png', MAX_PHOTO_BYTES);
  await expect(replace).not.toHaveAttribute('aria-disabled', 'true');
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
  await expect(replace).not.toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
  await expect.poll(async () => (await shownPhotos(browser)).account?.width ?? 0, { timeout: 10_000 }).toBeGreaterThan(0);

  const [removed] = await Promise.all([
    browser.waitForResponse(PHOTO_ROUTE, { timeout: 30_000 }),
    remove.tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(toast(screen, 'أُزيلت صورة الحساب.')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => shownPhotos(browser), { timeout: 10_000 }).toEqual({ account: null, header: null });
  // The pressed button is gone, so the keyboard goes on from the one that stays.
  await expect(add).toBeFocused();
  await expect(accountButton(screen, 'Rama')).toBeVisible();
});
