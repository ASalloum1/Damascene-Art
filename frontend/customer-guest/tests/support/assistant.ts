import type { Browser } from '@e2e-dev/web';
import type { Screen } from 'e2e';
import { expect } from 'e2e';

// The window of the assistant (src/assistant/), with the chatbot stand-in in place of the models (scripts/chatbot-stand-in.js).

const WORDS = {
  ar: { button: 'المساعد الذكي، Damascene Art', window: 'نافذة المساعد الذكي', field: 'اكتب سؤالك' },
  en: { button: 'Smart assistant, Damascene Art', window: 'Smart assistant window', field: 'Write your question' },
};
type Language = keyof typeof WORDS;

export async function usePreferences(browser: Browser, { language, theme }: { language: Language; theme: 'light' | 'dark' }) {
  await browser.addInitScript((prefs) => {
    localStorage.setItem('damascene.auth.customer.language.v1', prefs.language);
    localStorage.setItem('damascene.auth.customer.theme.v1', prefs.theme);
  }, { language, theme });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
}

export async function openChat(screen: Screen, language: Language = 'ar') {
  await screen.getByRole('button', WORDS[language].button).tap();
  const drawer = screen.getByRole('dialog', WORDS[language].window);
  await expect(drawer).toBeVisible();
  return drawer;
}

export async function send(drawer: Awaited<ReturnType<typeof openChat>>, text: string, language: Language = 'ar') {
  const input = drawer.getByLabel(WORDS[language].field);
  await input.fill(text);
  await input.press('Enter');
}
