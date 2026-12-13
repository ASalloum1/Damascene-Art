// #252 round 5 (owner): every item in a result row sits on one level: name, match % with its
// bar, price and arrow, in the closest product's caption and in «منتجات قريبة أخرى».
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { rowCentres } from './support/rowCentres.js';

const MATCHING_PHOTO = 'tests/fixtures/reference.png';
const DROP = {
  ar: 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك',
  en: 'Photo upload area. Click to choose a photo or drag one from your device',
};

const spread = (centres: Record<string, number | null>) => {
  const values = Object.values(centres).filter((value): value is number => typeof value === 'number');
  return Math.max(...values) - Math.min(...values);
};

for (const language of ['ar', 'en'] as const) {
  test(`in ${language} the caption and the rows keep name, match, bar, price and arrow on one level`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 900 });
    await app.open('/');
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open('/visual-search');
    await screen.getByRole('main').getByRole('button', DROP[language]).setInputFiles(MATCHING_PHOTO);
    await expect(screen.getByRole('main').getByText('Copper Tray').first()).toBeVisible({ timeout: 20_000 });
    await browser.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => setTimeout(resolve, 500))));

    const centres = await browser.evaluate(rowCentres);
    console.log(language, JSON.stringify(centres));
    expect(Object.values(centres.pill).every((value) => typeof value === 'number')).toBe(true);
    expect(Object.values(centres.row).every((value) => typeof value === 'number')).toBe(true);
    expect(spread(centres.pill)).toBeLessThanOrEqual(1);
    expect(spread(centres.row)).toBeLessThanOrEqual(1);
  });
}
