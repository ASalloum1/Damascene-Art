import type { Screen } from 'e2e';
import { expect } from 'e2e';

export async function openFromRail(screen: Screen, destination: string | RegExp) {
  await screen.getByRole('navigation', /^(القائمة الرئيسية|Main navigation)$/).getByRole('link', destination).tap();
  // Move off the expanded rail before interacting with the content it covers.
  await screen.getByRole('banner').getByRole('heading', { level: 1 }).hover();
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
