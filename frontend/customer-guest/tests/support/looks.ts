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

/** Sheets of paper drawn on a page. They stay light in the dark theme, as paper does; their words are still measured. */
const PAPERS = '.en-letter > div';

/**
 * readPageLook for this site. Its pages lie on a wall, a picture tiled over the colour of the wall (styles/base.css), and
 * a contrast cannot be read over a picture. So the wall shows its colour alone while the page is measured. The colours of
 * the site have names of their own.
 */
export async function pageLook(browser: Browser) {
  await browser.evaluate((papers) => {
    document.querySelectorAll(papers).forEach((sheet) => sheet.classList.add('is-paper'));
    const bare = document.head.appendChild(document.createElement('style'));
    bare.id = 'bare-wall';
    bare.textContent = ':root, :root * { --tile: none !important; transition: none !important; }';
  }, PAPERS);
  const look = await browser.evaluate(readPageLook);
  const lostColors = await browser.evaluate(() => {
    document.getElementById('bare-wall')!.remove();
    document.querySelectorAll('.is-paper').forEach((sheet) => sheet.classList.remove('is-paper'));
    const page = getComputedStyle(document.querySelector('main')!);
    return ['ground', 'raised', 'ink', 'soft', 'line', 'fill', 'on-fill', 'leaf'].filter((name) => !page.getPropertyValue(`--${name}`));
  });
  return { ...look, lostColors, lightAreas: look.lightAreas.filter((area: string) => area !== 'is-paper') };
}

/** What reads badly on the open page on a computer and on a phone (lookProblems). `path` also checks its address. */
export async function problemsAtBothSizes(browser: Browser, where: string, language: Language, theme: Theme, path?: string) {
  const problems: string[] = [];
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    problems.push(...lookProblems(await pageLook(browser), { language, theme, where: `${where} at ${viewport.width}px`, path }));
  }
  return problems;
}
