import type { Browser } from '@e2e-dev/web';
import { lookProblems, readPageLook } from '../../../tests/support/pageLook.mjs';

type Language = 'ar' | 'en';
type Theme = 'light' | 'dark';

export const LOOKS: readonly (readonly [Language, Theme])[] = [['ar', 'light'], ['ar', 'dark'], ['en', 'light'], ['en', 'dark']];

/** Saves the visitor's language and theme. A page of the site must be open, and the next one opened uses them. */
export function saveLook(browser: Browser, language: Language, theme: Theme) {
  return browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.customer.language.v1', lang);
    localStorage.setItem('damascene.auth.customer.theme.v1', mode);
  }, [language, theme]);
}

/** What reads badly on the open page on a computer and on a phone (lookProblems). `path` also checks its address. */
export async function problemsAtBothSizes(browser: Browser, where: string, language: Language, theme: Theme, path?: string) {
  const problems: string[] = [];
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    problems.push(...lookProblems(await browser.evaluate(readPageLook), { language, theme, where: `${where} at ${viewport.width}px`, path, emptyFields: false }));
  }
  return problems;
}
