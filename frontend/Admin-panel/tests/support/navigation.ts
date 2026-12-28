import type { Screen } from 'e2e';

export async function openFromRail(screen: Screen, destination: string | RegExp) {
  await screen.getByRole('navigation').getByRole('link', destination).tap();
  // Move off the open menu before interacting with the content it covers. The page's name stands over the
  // middle of the top bar, so the pointer goes to a button in it.
  await screen.getByRole('button', /^(قائمة الحساب|Account menu)$/).hover();
}
