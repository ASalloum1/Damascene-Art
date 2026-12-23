import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';

/** Presses the button on the sign-in or register page. scripts/google-stand-in.js answers for Google. */
export async function goToGoogle(screen: Screen, english = false) {
  await screen.getByRole('main').getByRole('button', english ? 'Continue with Google' : 'الدخول عبر Google').tap();
  await expect(screen.getByRole('heading', english ? 'Choose an account' : 'اختيار حساب')).toBeVisible({ timeout: 10_000 });
}

/** Picks an account on Google's page by its address, which decides how Google answers (ACCOUNTS there). */
export function pickGoogleAccount(screen: Screen, email: string) {
  return screen.getByRole('link', email, { exact: false }).tap();
}

/** From the open sign-in page to Google and back with the answer for `email`. */
export async function signInWithGoogle(app: App, screen: Screen, email: string) {
  await app.open('/login');
  await goToGoogle(screen);
  await pickGoogleAccount(screen, email);
}

/** The days that «تذكرني» keeps this browser signed in, or null for a session that ends with the browser. */
export async function rememberedDays(browser: Browser) {
  const session = (await browser.cookies()).find(({ name }) => name === 'damascene_customer_session');
  if (!session) throw new Error('This browser has no customer session.');
  return session.expires ? Math.round((session.expires - Date.now() / 1000) / 86_400) : null;
}
