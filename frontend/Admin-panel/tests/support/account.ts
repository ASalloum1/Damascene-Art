import type { Screen } from 'e2e';

export async function choosePreference(screen: Screen, row: 'اللغة' | 'المظهر' | 'Language' | 'Appearance', option: string) {
  const account = screen.getByRole('banner');
  await account.getByRole('button', /^(قائمة الحساب|Account menu)$/).tap();
  await account.getByRole('button', new RegExp('^' + row + ':')).tap();
  await account.getByRole('group', row).getByRole('button', option).tap();
}
