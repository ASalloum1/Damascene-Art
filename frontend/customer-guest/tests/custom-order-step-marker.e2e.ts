import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { stepMarkerOffsets } from './support/stepMarkerCentres.js';

// #245 (owner, 13 Dec 2026): in the custom-order form's step markers, the digit (or the done
// step's ✓) sits in the middle of its 32 px circle, in every state, language and theme. The
// measure is the drawn digit against the circle, not any font value, so it holds whichever
// font the storefront uses.

async function openForm({ app, browser }, language: 'ar' | 'en', theme: 'light' | 'dark', path: string) {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open(`/?step-marker=${language}-${theme}`);
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.customer.language.v1', lang);
    localStorage.setItem('damascene.auth.customer.theme.v1', mode);
  }, [language, theme]);
  await app.open(path);
}

// The form, and its round-3 prototype (form C) that the owner reviews beside it.
const FORMS = [
  { name: 'the form', path: '/custom-order' },
  { name: 'prototype form C', path: '/custom-order?variant=C' },
];

for (const form of FORMS) {
  for (const language of ['ar', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${form.name}: the step markers' digits and ✓ sit in the middle of their circles (${language}, ${theme})`, { session: 'customer' }, async ({ app, browser, screen }) => {
        await openForm({ app, browser }, language, theme, form.path);
        const main = screen.getByRole('main');
        const steps = main.getByRole('navigation', language === 'ar' ? 'خطوات الطلب' : 'Request steps');
        await expect(steps).toBeVisible({ timeout: 10_000 });
        // Fonts load before the glyphs are measured.
        await browser.evaluate(() => document.fonts.ready.then(() => true));

        // Step 1: the current step and three upcoming ones.
        const first = await browser.evaluate(stepMarkerOffsets);
        console.log(`step markers, ${form.name}, ${language} ${theme}, step 1:`, JSON.stringify(first));
        expect(first.map((m) => m.state)).toEqual(['current', 'todo', 'todo', 'todo']);

        // Step 2: a done step (✓), the current one, and two upcoming.
        await main.getByRole('button', language === 'ar' ? /^كميات لجهة أو شركة/ : /^Quantities for an organization/).tap();
        await expect.poll(() => browser.evaluate(() => document.querySelectorAll('nav li[data-state="done"]').length), { timeout: 10_000 }).toBe(1);
        const second = await browser.evaluate(stepMarkerOffsets);
        console.log(`step markers, ${form.name}, ${language} ${theme}, step 2:`, JSON.stringify(second));
        expect(second.map((m) => m.state)).toEqual(['done', 'current', 'todo', 'todo']);

        for (const marker of [...first, ...second]) {
          expect(Math.abs(marker.offset), `${marker.state} «${marker.content}» is ${marker.offset} px off the circle's middle`).toBeLessThanOrEqual(0.5);
        }
      });
    }
  }
}
