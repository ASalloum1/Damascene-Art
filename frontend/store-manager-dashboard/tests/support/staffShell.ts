import type { Screen } from 'e2e';
import { expect } from 'e2e';

export async function openFromRail(screen: Screen, destination: string | RegExp) {
  await screen.getByRole('navigation', /^(القائمة الرئيسية|Main navigation)$/).getByRole('link', destination).tap();
  // Move off the open menu before interacting with the content it covers. The page's name stands over the
  // middle of the top bar, so the pointer goes to a button in it.
  await screen.getByRole('button', /^(قائمة الحساب|Account menu)$/).hover();
}

export async function expectMobileDrawerClosed(screen: Screen) {
  await expect(screen.getByRole('navigation', /^(القائمة الرئيسية|Main navigation)$/, { visible: true })).toHaveCount(0);
  await expect(screen.getByRole('dialog', /^(القائمة الرئيسية|Main navigation)$/, { visible: true })).toHaveCount(0);
}

export async function choosePreference(screen: Screen, row: 'اللغة' | 'المظهر' | 'Language' | 'Appearance', option: string) {
  const account = screen.getByRole('banner');
  await account.getByRole('button', /^(قائمة الحساب|Account menu)$/).tap();
  await account.getByRole('button', new RegExp('^' + row + ':')).tap();
  await account.getByRole('group', row).getByRole('button', option).tap();
}
