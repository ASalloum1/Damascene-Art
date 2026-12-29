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
const PAPERS = '.en-letter > div, .ad-paper, .mo-paper > div, .bill, .bill-in, .by-down';
/** The darkest a page may be in the light theme. A wall in the colour of a photo or of its page is a middle tone (lib/surface.ts), about 0.42. */
const WALL = 0.35;

/**
 * readPageLook for this site. Its pages lie on a wall, a picture tiled over the colour of the wall (styles/base.css), and
 * a contrast cannot be read over a picture. So the wall shows its colour alone while the page is measured. The colours of
 * the site have names of their own.
 */
export async function pageLook(browser: Browser) {
  await browser.evaluate((papers) => {
    document.querySelectorAll(papers).forEach((sheet) => sheet.classList.add('is-paper'));
    // A shape cut out of its colour is drawn under the words by ::before: the words are measured on that colour.
    for (const element of document.querySelectorAll<HTMLElement>('main *')) {
      const { content, zIndex, position, backgroundColor, opacity } = getComputedStyle(element, '::before');
      if (content !== 'none' && opacity !== '0' && zIndex === '-1' && position === 'absolute' && backgroundColor !== 'rgba(0, 0, 0, 0)') { element.dataset.shape = element.style.backgroundColor; element.style.backgroundColor = backgroundColor; }
    }
    const bare = document.head.appendChild(document.createElement('style'));
    bare.id = 'bare-wall';
    bare.textContent = ':root, :root * { --tile: none !important; transition: none !important; }';
  }, PAPERS);
  const look = await browser.evaluate(readPageLook);
  const lostColors = await browser.evaluate(() => {
    document.getElementById('bare-wall')!.remove();
    document.querySelectorAll('.is-paper').forEach((sheet) => sheet.classList.remove('is-paper'));
    document.querySelectorAll<HTMLElement>('[data-shape]').forEach((element) => { element.style.backgroundColor = element.dataset.shape!; delete element.dataset.shape; });
    if (location.pathname.startsWith('/staff')) return null; // it takes its colours from the palette of the staff panels
    const page = getComputedStyle(document.querySelector('main')!);
    return ['ground', 'raised', 'ink', 'soft', 'line', 'fill', 'on-fill', 'leaf'].filter((name) => !page.getPropertyValue(`--${name}`));
  });
  return { ...look, lostColors: lostColors ?? look.lostColors, lightAreas: look.lightAreas.filter((area: string) => !/\bis-paper$|^(solid|tk-way)$/.test(area)) }; // a filled button is light in the dark, however tall
}

/** What reads badly on the open page on a computer and on a phone (lookProblems). `path` also checks its address. */
export async function problemsAtBothSizes(browser: Browser, where: string, language: Language, theme: Theme, path?: string) {
  const problems: string[] = [];
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    const look = await pageLook(browser);
    problems.push(...lookProblems(look, { language, theme, where: `${where} at ${viewport.width}px`, path }).filter((problem) => theme === 'dark' || look.brightness < WALL || !problem.includes(': brightness ')));
  }
  return problems;
}
