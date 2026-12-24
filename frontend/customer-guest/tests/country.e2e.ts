import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const zone = process.env.E2E_BROWSER_TIMEZONE ?? 'Asia/Damascus';
const suggested = zone === 'Europe/Berlin' ? 'DE' : 'SY';

// The dropdown keeps the size of the field it lines up with. Locators check sizes, model-free so CI runs them in every
// zone: the model misjudged them both ways.
const expectSameSize = async (field, other) => {
  const [a, b] = [await field.boundingBox(), await other.boundingBox()];
  expect(Math.abs(a.width - b.width)).toBeLessThan(1.5);
  expect(Math.abs(a.height - b.height)).toBeLessThan(1.5);
};

// One form per test: the model reads the test's name too, and looked for the other form in the picture.
test('the country name is legible in the account address form', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/addresses');
  await main.getByRole('button', /^إضافة عنوان/).tap();
  await main.getByRole('combobox', 'البلد').selectOption('ألمانيا');
  await agent.assert(
    'In the form headed عنوان جديد, the first field has the label البلد above it and shows ألمانيا at its right side. The name is fully legible, with no clipping or overlap.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the country name is legible in the checkout address form', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  // Show the form without changing the saved session's real cart.
  await browser.route('**/api/customers/cart-summary', route => route.fulfill({ json: { data: {
    items_count: 1, total: 42, product_carts: [{ id: 1, count: 1, current_unit_price: 42, current_sum_price: 42,
      product: { id: 1, name: 'Wooden Box', image: '/storage/wooden-box.jpg' } }],
  } } }));
  await app.open('/checkout');
  await main.getByLabel('عنوان التوصيل').selectOption('+ إضافة عنوان جديد');
  await main.getByRole('combobox', 'البلد').selectOption('سوريا');
  await browser.evaluate(() => document.querySelector('select[name="country"]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await agent.assert(
    'In the new address form of the checkout, the country dropdown shows سوريا clearly on the right, with its label البلد and a dropdown indicator. It is fully legible, without clipping or overlap.',
    { vision: 'only', timeout: 120_000 },
  );
});

test(`new addresses suggest the device country in ${zone} and preserve a manual choice`, { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/addresses');
  const main = screen.getByRole('main');
  await main.getByRole('button', /^إضافة عنوان/).tap();
  const country = main.getByRole('combobox', 'البلد');
  await expect(country).toHaveValue(suggested);
  await expectSameSize(country, main.getByRole('textbox', 'المدينة'));
  expect(await browser.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(zone);
  const readOptions = () => browser.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('select[name="country"]')!;
    const names = [...select.options].filter(option => option.value).map(option => option.text);
    const collator = new Intl.Collator(document.documentElement.lang);
    return {
      count: names.length, label: select.selectedOptions[0].text, direction: getComputedStyle(select).direction,
      sorted: names.every((name, i) => !i || collator.compare(names[i - 1], name) <= 0),
      fits: document.documentElement.scrollWidth <= window.innerWidth,
    };
  });
  // Every ISO 3166 code except IL, left out until the owner decides (ADR 0050).
  expect(await readOptions()).toEqual({ count: 248, label: suggested === 'DE' ? 'ألمانيا' : 'سوريا', direction: 'rtl', sorted: true, fits: true });
  await country.selectOption('لبنان');
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('banner').getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة').getByRole('radio', 'English').tap();
  const drawer = screen.getByRole('dialog', 'Menu');
  await drawer.getByRole('radio', 'Dark').tap();
  await drawer.getByRole('button', 'Close menu').tap();
  await expect(main.getByRole('combobox', 'Country')).toHaveValue('LB');
  expect(await readOptions()).toEqual({ count: 248, label: 'Lebanon', direction: 'ltr', sorted: true, fits: true });
});

test(`the checkout country dropdown suggests the device country in ${zone} at the postal code field's size`, { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  // Show the form without changing the saved session's real cart.
  await browser.route('**/api/customers/cart-summary', route => route.fulfill({ json: { data: {
    items_count: 1, total: 42, product_carts: [{ id: 1, count: 1, current_unit_price: 42, current_sum_price: 42,
      product: { id: 1, name: 'Wooden Box', image: '/storage/wooden-box.jpg' } }],
  } } }));
  await app.open('/checkout');
  await main.getByLabel('عنوان التوصيل').selectOption('+ إضافة عنوان جديد');
  const country = main.getByRole('combobox', 'البلد');
  await expect(country).toHaveValue(suggested);
  await expectSameSize(country, main.getByRole('textbox', 'الرمز البريدي'));
});

test('editing recognizes saved codes and legacy names but requires a choice for unknown text', { session: 'customer' }, async ({ app, browser, screen }) => {
  const addresses = ['LB', 'Germany', 'سوريا', 'Unknown'].map((country, id) => ({
    id: id + 1, city: 'City' + id, street: 'Main Road', country, zip_code: '10011',
  }));
  await browser.route('**/api/customers/addresses', route => route.fulfill({ json: { data: { addresses } } }));
  await app.open('/addresses');
  const main = screen.getByRole('main');
  await expect(main.getByText('لبنان')).toBeVisible();
  await expect(main.getByText('Germany')).toBeVisible();
  for (const [index, code] of ['LB', 'DE', 'SY', ''].entries()) {
    await main.getByRole('button', 'تعديل عنوان City' + index).tap();
    const country = main.getByRole('combobox', 'البلد');
    await expect(country).toHaveValue(code);
    if (!code) {
      await main.getByRole('button', 'حفظ التعديل').tap();
      await expect(country).toHaveAttribute('aria-invalid', 'true');
      await expect(country).toBeFocused();
    }
    await main.getByRole('button', 'إغلاق', { exact: true }).tap();
  }
});
