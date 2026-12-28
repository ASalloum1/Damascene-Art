import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { chooseCountry, countryField } from './support/address.ts';
import { lookIn, readIn } from './support/header.ts';

const zone = process.env.E2E_BROWSER_TIMEZONE ?? 'Asia/Damascus';
const suggested = zone === 'Europe/Berlin' ? 'ألمانيا' : 'سوريا';

const mainOf = (screen: Screen) => screen.getByRole('main');

/** Opens the form of a new address on «عناويني». */
async function newAddress(app: App, screen: Screen) {
  await app.open('/addresses');
  await mainOf(screen).getByRole('button', 'إضافة عنوان').tap({ timeout: 10_000 });
}
/** Opens the same form at the checkout, without changing the saved session's real cart. */
async function newAddressAtCheckout(app: App, browser: Browser, screen: Screen) {
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ json: { data: {
    items_count: 1, subtotal: 42, discount: 0, total: 42,
    payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', payment_method_label_en: 'Cash on delivery', product_carts: [{ id: 1, product_id: 1, count: 1, current_unit_price: 42, current_sum_price: 42, in_stock: true, quantity_available: true, customer_visible: true, max_quantity: 10,
      product: { id: 1, name: 'Wooden Box', image: '/storage/wooden-box.jpg' } }],
  } } }));
  await app.open('/checkout');
  await mainOf(screen).getByRole('button', 'غيّر العنوان').tap({ timeout: 10_000 });
  await mainOf(screen).getByRole('radio', /عنوان آخر/).check();
}

/** The country is a button that opens a list, and looks like a field of the sheet: as wide as the street, and as high as the
 *  postal code, which a country without codes does not ask for. Locators check sizes, model-free so CI runs them in every
 *  zone: the model misjudged them both ways. */
async function expectSizeOfField(screen: Screen) {
  await chooseCountry(screen, 'ألمانيا');
  const size = (name: RegExp) => mainOf(screen).getByRole('textbox', name).boundingBox();
  const country = await countryField(screen).boundingBox(), street = await size(/^الشارع والبناء/), code = await size(/^الرمز البريدي/);
  expect.soft(Math.abs(country!.width - street!.width)).toBeLessThan(1.5);
  expect.soft(Math.abs(country!.height - code!.height)).toBeLessThan(1.5);
}

/** Opens the list, reads it and closes it again. */
async function readList(browser: Browser, screen: Screen) {
  await countryField(screen).tap();
  await expect(screen.getByRole('option').first()).toBeVisible();
  const list = await browser.evaluate(() => {
    const names = [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent!.trim());
    const collator = new Intl.Collator(document.documentElement.lang), [first, ...others] = names;
    return {
      count: names.length, first, direction: getComputedStyle(document.querySelector('[role="listbox"]')!).direction,
      // The country of the device stands first, and the others follow by name.
      sorted: others.every((name, i) => !i || collator.compare(others[i - 1], name) <= 0),
      fits: document.documentElement.scrollWidth <= window.innerWidth,
    };
  });
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('option')).toHaveCount(0);
  return list;
}

// One form per test: the model reads the test's name too, and looked for the other form in the picture.
test('the country name is legible in the account address form', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await newAddress(app, screen);
  await chooseCountry(screen, 'ألمانيا');
  await agent.assert(
    'On the sheet headed عنوان جديد, the first field has the label البلد above it. It shows a small German flag at its right side, then the name ألمانيا beside the flag, and a small arrow at its left end. The name is easy to read, not pale or faint, with no clipping or overlap.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the country name is legible in the checkout address form', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await newAddressAtCheckout(app, browser, screen);
  await chooseCountry(screen, 'سوريا');
  await countryField(screen).scrollIntoView();
  await agent.assert(
    'On the sheet headed عنوان جديد, the field under the label البلد shows a small Syrian flag at its right side, then the name سوريا beside the flag, and a small arrow at its left end. The name is easy to read, not pale or faint, with no clipping or overlap.',
    { vision: 'only', timeout: 120_000 },
  );
});

test(`new addresses suggest the device country in ${zone} and preserve a manual choice`, { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await newAddress(app, screen);
  const country = countryField(screen);
  await expect(country).toHaveText(suggested);
  await expectSizeOfField(screen);
  expect(await browser.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(zone);
  // Every ISO 3166 code except IL, left out until the owner decides (ADR 0050).
  expect.soft(await readList(browser, screen)).toEqual({ count: 248, first: suggested, direction: 'rtl', sorted: true, fits: true });
  await chooseCountry(screen, 'لبنان');
  await readIn(screen, 'en');
  await lookIn(screen, 'dark');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.soft(country).toHaveText('Lebanon');
  expect.soft(await readList(browser, screen)).toEqual({ count: 248, first: suggested === 'ألمانيا' ? 'Germany' : 'Syria', direction: 'ltr', sorted: true, fits: true });
});

test(`the checkout suggests the device country in ${zone} in a field like the others`, { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await newAddressAtCheckout(app, browser, screen);
  await expect(countryField(screen)).toHaveText(suggested);
  await expectSizeOfField(screen);
});

test('editing recognizes saved codes and legacy names but requires a choice for unknown text', { session: 'customer' }, async ({ app, browser, screen }) => {
  const addresses = ['LB', 'Germany', 'سوريا', 'Unknown'].map((country, id) => ({
    id: id + 1, city: 'City' + id, street: 'Main Road', country, zip_code: '10011',
  }));
  await browser.route('**/api/customers/addresses', (route) => route.fulfill({ json: { data: { addresses } } }));
  let saved = 0;
  await browser.route(/\/api\/customers\/addresses\/\d+$/, (route) => { saved += 1; return route.fulfill({ status: 500, json: {} }); });
  await app.open('/addresses');
  const main = mainOf(screen);
  await expect.soft(main.getByRole('listitem').filter({ hasText: 'City0' })).toContainText('لبنان', { timeout: 10_000 });
  await expect.soft(main.getByRole('listitem').filter({ hasText: 'City1' })).toContainText('Germany');
  for (const [index, name] of ['لبنان', 'ألمانيا', 'سوريا', 'اختر بلداً'].entries()) {
    await main.getByRole('button', `تعديل العنوان: City${index}`).tap();
    const country = countryField(screen);
    await expect.soft(country).toHaveText(name);
    if (index === 3) {
      await main.getByRole('button', 'حفظ التعديل').tap();
      await expect.soft(main.getByText('اختر بلداً من القائمة.')).toBeVisible();
      await expect.soft(country).toHaveAttribute('aria-invalid', 'true');
      await expect.soft(country).toBeFocused();
      expect.soft(saved).toBe(0);
    }
    await main.getByRole('button', 'إلغاء').tap();
  }
});
