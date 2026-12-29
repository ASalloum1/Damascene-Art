import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { readIn } from './support/header.ts';
import { pageLook, saveLook } from './support/looks.ts';
import { addPlacePhoto, chooseProduct, madePicture, makeButton, prepareScene, SHOWN_PRODUCT, whereField } from './support/scene.ts';

// The page «المنتج في غرفتك» (src/in-room/) as a customer meets it: the field for the place, a picture of any
// shape and what can be done with it, the last pictures, a failure, and a photo that is dropped.
// Pictures come from the E2E stack's scene stand-in (scripts/e2e-stack.js); no model is called.

async function openRoom(app: App, browser: Browser, theme: 'light' | 'dark', width = 1440, height = 900) {
  await browser.setViewport({ width, height });
  await app.open('/faq');
  await saveLook(browser, 'ar', theme);
  // As in a new tab: nothing is chosen or written yet.
  await browser.evaluate(() => sessionStorage.clear());
  await app.open('/scene-editor');
}

test('the field for the place grows with the text and shrinks back', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openRoom(app, browser, 'light');
  const field = whereField(screen);
  await expect(field).toBeVisible({ timeout: 10_000 });
  const height = () => browser.evaluate(() => Math.round(document.querySelector('.rm-where textarea')!.getBoundingClientRect().height));

  const empty = await height();
  await field.fill('ضع المنتج على رف خشبي قرب نافذة. '.repeat(14));
  // The whole text can be read without scrolling inside the field.
  expect(await height()).toBeGreaterThan(empty + 60);
  expect(await browser.evaluate(() => { const { scrollHeight, clientHeight } = document.querySelector('.rm-where textarea')!; return scrollHeight - clientHeight; })).toBeLessThanOrEqual(1);
  await field.fill('');
  expect(await height()).toBe(empty);
});

test('a picture reads well in light and dark, and comes back from the last ones', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openRoom(app, browser, 'light');
  const main = screen.getByRole('main');
  const words = `ضع المنتج في ركن مجلس دمشقي ${Date.now()}`;
  await prepareScene(screen, words);
  await makeButton(screen).tap();
  await expect(madePicture(screen, words)).toBeVisible({ timeout: 30_000 });

  // The picture on show is marked among the last ones, and no other is.
  const last = main.getByRole('region', 'الصور التي صنعتها');
  await expect(last.getByText('معروض الآن')).toBeVisible({ timeout: 10_000 });
  const marked = () => browser.evaluate(() => [...document.querySelectorAll('.rm-last button[aria-pressed="true"]')].map((one) => one.getAttribute('aria-label')));
  expect(await marked()).toEqual([`أظهر الصورة: ${words}`]);
  // What can be done with it reads well on the page's wall, «احفظ الصورة» among it. The wall takes the colour of
  // the table that the product was photographed on, so it may be darker than the other light pages.
  const problems = async (theme: 'light' | 'dark') => lookProblems(await pageLook(browser), { language: 'ar', theme, where: 'a picture' }).filter((one: string) => theme === 'dark' || !one.includes('brightness'));
  await expect(main.getByRole('button', 'احفظ الصورة')).toBeVisible();
  expect(await problems('light')).toEqual([]);

  await openRoom(app, browser, 'dark');
  await expect(last.getByRole('button', `أظهر الصورة: ${words}`)).toBeVisible({ timeout: 10_000 });
  await expect(madePicture(screen, words)).toHaveCount(0);
  await last.getByRole('button', `أظهر الصورة: ${words}`).tap();
  await expect(madePicture(screen, words)).toBeVisible();
  await expect(last.getByText('معروض الآن')).toBeVisible();
  expect(await marked()).toEqual([`أظهر الصورة: ${words}`]);
  await expect(main.getByRole('button', 'احفظ الصورة')).toBeVisible();
  expect(await problems('dark')).toEqual([]);
});

// #255: a picture that is not 4:3 is shown whole. Portrait 9:16 and landscape 16:9, the usual other shapes.
const SHAPES = [
  { name: 'tall', width: 576, height: 1024 },
  { name: 'wide', width: 1024, height: 576 },
] as const;

/** The picture as it is drawn, its product and what can be done with it, the words of the note under them, and the assistant's round button. */
function resultBoxes(browser: Browser) {
  return browser.evaluate(() => {
    const rect = (element: Element) => { const { left, top, right, bottom, width, height } = element.getBoundingClientRect(); return { left, top, right, bottom, width, height }; };
    const image = document.querySelector<HTMLImageElement>('.rm-answer figure img')!;
    const note = document.createRange();
    note.selectNodeContents(document.querySelector('.rm-answer .rm-true')!);
    return {
      picture: rect(image), fit: getComputedStyle(image).objectFit, natural: image.naturalWidth / image.naturalHeight,
      buttons: [...document.querySelectorAll('.rm-answer :is(.rm-product, .rm-ways button, .rm-product ~ .link)')].map((one) => ({ name: one.textContent!.trim(), ...rect(one) })),
      note: { left: note.getBoundingClientRect().left, words: note.toString() }, price: rect(document.querySelector('.rm-answer .rm-product strong')!), assistant: rect(document.querySelector('.ask-button, .hr-ask')!),
      page: { width: document.documentElement.clientWidth, height: innerHeight, over: document.documentElement.scrollWidth - innerWidth },
    };
  });
}

for (const shape of SHAPES) {
  test(`a ${shape.name} picture is shown whole, and its buttons stand beside or under it`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${shape.width}" height="${shape.height}"><rect width="100%" height="100%" fill="#1d6b52"/></svg>`;
    await browser.route(/\/api\/customers\/scene\/customer-edit$/, (route) => route.fulfill({ status: 200, json: { id: 94000 + shape.width, image_url: `/test-scene-${shape.name}.svg` } }));
    await browser.route(new RegExp(`/test-scene-${shape.name}\\.svg$`), (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }));

    await openRoom(app, browser, 'light');
    const words = `مشهد ${shape.name}`;
    await prepareScene(screen, words);
    await makeButton(screen).tap();
    await expect(madePicture(screen, words)).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await resultBoxes(browser)).natural).toBe(shape.width / shape.height);

    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 844 }]) {
      await browser.setViewport(viewport);
      const { picture, fit, natural, buttons, note, price, assistant, page } = await resultBoxes(browser);
      const at = `${shape.name} at ${viewport.width}px`;
      // Nothing of it is cut off or pressed out of shape, and it fits on the screen.
      if (fit !== 'contain') expect(Math.abs(picture.width / picture.height / natural - 1), at).toBeLessThan(0.02);
      expect(picture.left, at).toBeGreaterThanOrEqual(-0.5);
      expect(picture.right, at).toBeLessThanOrEqual(page.width + 0.5);
      expect(picture.height, at).toBeLessThanOrEqual(page.height);
      expect(page.over, at).toBeLessThanOrEqual(0);
      expect(buttons.map(({ name }) => name), at).toEqual([`${SHOWN_PRODUCT}$125 $150`, 'أضف إلى السلة', 'احفظ الصورة', 'جرّب مكاناً آخر', 'اطلبه باسمك أو بتعديل تريده']);
      for (const button of buttons) {
        const over = button.left < picture.right - 0.5 && picture.left < button.right - 0.5 && button.top < picture.bottom - 0.5 && picture.top < button.bottom - 0.5;
        expect(over, `${button.name}, ${at}`).toBe(false);
        expect(button.left, `${button.name}, ${at}`).toBeGreaterThanOrEqual(0);
        expect(button.right, `${button.name}, ${at}`).toBeLessThanOrEqual(page.width);
        expect(button.height, `${button.name}, ${at}`).toBeGreaterThanOrEqual(44);
      }
      // On a laptop the assistant's button stays where it is while the page scrolls and reaches a little over the margin, so what is read has to end beside it. On a phone it is in the header.
      expect(note.words, at).toContain('صورة تقريبية من صنع الذكاء الاصطناعي');
      expect(assistant.width, at).toBeGreaterThan(40);
      if (viewport.width >= 960) for (const { name, left } of [{ name: 'the note', left: note.left }, { name: 'the price', left: price.left }]) expect(left, `${name}, ${at}`).toBeGreaterThanOrEqual(assistant.right);
    }
  });
}

// #179: a message shown before the language is switched used to stay in the old language.
test('an outage on the room page is explained immediately in either language', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.down' } }));
  await openRoom(app, browser, 'light');
  const alert = screen.getByRole('main').getByRole('alert');
  await prepareScene(screen, 'رف خشبي');
  await makeButton(screen).tap();
  await expect(alert).toHaveText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.');
  await readIn(screen, 'en');
  await expect(alert).toHaveText('The service is unavailable right now. Please try again later.');
});

test('why no picture came follows a switch of the language, and nothing chosen is lost', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.unavailable' } }));
  await openRoom(app, browser, 'light');
  const main = screen.getByRole('main');
  await prepareScene(screen, 'رف خشبي');
  await makeButton(screen).tap();
  await expect(main.getByRole('alert')).toHaveText('لا نستطيع صنع الصور الآن. أعد المحاولة بعد قليل.', { timeout: 10_000 });
  await readIn(screen, 'en');
  await expect(main.getByRole('alert')).toHaveText('We cannot make pictures right now. Try again shortly.');
  await expect(main.getByRole('textbox', /^Where should we put it\?/)).toHaveValue('رف خشبي');
  await expect(main.getByRole('img', 'The photo of the place that you chose')).toBeVisible();
});

// The stack lets the suite make 1000 pictures a day, so the answers of a used-up day are laid over the real ones here.
// The server's own counting is in backend/tests/Feature/Scene/ProductInPlaceTest.php.
test('when the pictures of the day are used up, the page says it and when the next one is possible', { session: 'customer' }, async ({ app, browser, screen }) => {
  const over = { daily_limit: 5, remaining: 0, resets_at: new Date(Date.now() + 6.5 * 3_600_000).toISOString() };
  let allowance: object = { ...over, remaining: 1 }, asked = 0;
  await browser.route(/\/api\/customers\/scene\/customer-edits$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ status: response.status, json: { ...await response.json() as object, allowance } });
  });
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, async (route) => {
    asked += 1;
    allowance = over;
    await route.fulfill({ status: 429, headers: { 'Retry-After': '23400' }, json: { error_code: 'rate_limited', message: 'x', allowance } });
  });
  await openRoom(app, browser, 'light');
  const main = screen.getByRole('main');
  const said = 'وصلت إلى الحد اليومي، وهو 5 صور. تستطيع صنع صورة جديدة بعد 7 ساعات.';
  await prepareScene(screen, 'رف خشبي');
  // The last one was made in another tab: this page learns it from the refusal.
  await makeButton(screen).tap();
  await expect(main.getByText(said, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect(makeButton(screen)).toBeDisabled();

  // It stands there on the next visit too, before anybody looks for a photo, in the language of the page.
  await openRoom(app, browser, 'light');
  await expect(main.getByText(said, { exact: true })).toBeVisible({ timeout: 10_000 });
  await readIn(screen, 'en');
  await expect(main.getByText('You have reached the daily limit of 5 pictures. You can make a new one in 7 hours.', { exact: true })).toBeVisible();
  await expect(main.getByRole('button', 'Make the picture')).toBeDisabled();
  expect(asked).toBe(1);
});

test('a photo dropped on its place is taken, and the page says what is still missing', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openRoom(app, browser, 'light');
  const main = screen.getByRole('main');
  const place = main.getByRole('region', 'صورة المكان');
  const noProduct = main.getByText('اختر المنتج الذي تريد أن تراه.'), noPlace = main.getByText('ارفع صورة للمكان الذي تريد أن تراه فيه.');
  await expect(whereField(screen)).toBeVisible({ timeout: 10_000 });
  await makeButton(screen).tap();
  await expect(noProduct).toBeVisible();
  await expect(noPlace).toBeVisible();

  // Synthetic DragEvents with a DataTransfer stand in for a drag from the desktop: dragover marks
  // the place, drop hands it the file. The browser's own drag-and-drop is not driven.
  const drag = (type: string) => browser.evaluate((eventType: string) => {
    const target = [...document.querySelectorAll('.rm-slot')].find((one) => one.querySelector('h2')?.textContent === 'صورة المكان')!.querySelector('button')!;
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
    target.dispatchEvent(new DragEvent(eventType, { bubbles: true, cancelable: true, dataTransfer: data }));
  }, type);
  // Around the place for a photo, or around the photo in it.
  const outline = () => browser.evaluate(() => { const over = document.querySelector('.rm-slot[data-over] :is(.rm-ask-for, .rm-frame)'); return over && getComputedStyle(over).outlineStyle; });

  expect(await outline()).toBeNull();
  await drag('dragover');
  await expect.poll(outline).toBe('solid');
  await drag('drop');
  await expect(place.getByRole('img', 'صورة المكان التي اخترتها')).toBeVisible({ timeout: 10_000 });
  await expect(place.getByRole('button', 'غيّر الصورة')).toBeVisible();
  expect(await outline()).toBeNull();

  await expect(noPlace).toHaveCount(0);
  await makeButton(screen).tap();
  await expect(noProduct).toBeVisible();
  await expect(noPlace).toHaveCount(0);
  await chooseProduct(screen);
  await expect(noProduct).toHaveCount(0);
  // Another photo takes the place of the first one.
  await addPlacePhoto(screen);
});
