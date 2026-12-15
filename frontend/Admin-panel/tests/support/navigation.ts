import type { Screen } from 'e2e';

export async function openFromRail(screen: Screen, destination: string | RegExp) {
  await screen.getByRole('navigation').getByRole('link', destination).tap();
  // Leave the expanded rail before interacting with the content it covers.
  await screen.getByRole('banner').getByRole('heading', { level: 1 }).hover();
}
