import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';
import { pressInRowMenu } from './support/rowMenu.ts';
import { staffXsrfToken } from './support/staffSignIn.ts';

// Seeded by backend/database/seeders/E2ECategoriesSeeder.php, in saved order:
// شناتي جلد (2 products), نحاسيات (3), صناديق موزاييك (2), أقمشة دامسكو
// (hidden, 2), تحف صدفية (1), إكسسوارات تراثية (empty), then the catalog
// seed's categories; two products have no category («غير مصنف»).
// #278 and spec #320 set what the page does; #404 shows it as one table in the order customers see.
const UNSAVED = 'تغييرات غير محفوظة';
const rowsOf = (main) => main.getByTestId(/^category-row-/);
const placeOf = (row) => row.getByRole('cell').first();
const editFrom = async (screen, row) => {
  await pressInRowMenu(screen, row, 'تعديل');
  return screen.getByRole('dialog', 'تعديل التصنيف');
};

test('an admin adds, edits, reorders and deletes categories without losing a product', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const cards = rowsOf(main);
  const card = (name: string) => cards.filter({ hasText: name });
  const strip = main.getByTestId('uncategorized-fixed-row');
  const toast = (text: string) => screen.getByRole('alert').filter({ hasText: text });
  // Other tests may leave products without a category, so the strip is read, not assumed.
  const stripCount = async () => {
    const text = (await strip.textContent()) ?? '';
    if (text.includes('منتجان')) return 2;
    if (text.includes('منتج واحد')) return 1;
    return Number(/(\d+) منتج/.exec(text)?.[1] ?? 0);
  };

  // The sidebar item opens the page at its own address.
  await app.open('/');
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'التصنيفات').tap();
  await expect(browser).toHaveURL(/\/categories$/);
  await expect(main.getByRole('heading', 'إدارة التصنيفات', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // Rows follow the saved order with 1, 2… and count every product, the hidden category's too.
  await expect(cards.first()).toContainText('شناتي جلد');
  await expect(placeOf(cards.first())).toHaveText('1');
  await expect(placeOf(card('نحاسيات'))).toHaveText('2');
  await expect(card('نحاسيات')).toContainText('3 منتجات');
  await expect(card('أقمشة دامسكو')).toContainText('منتجان');
  await expect(card('أقمشة دامسكو').getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(card('تحف صدفية')).toContainText('بدون اسم إنجليزي');
  await expect(card('إكسسوارات تراثية')).toContainText('لا توجد منتجات');
  // Beside them stands how many customers find now: none of a hidden category, and an empty one is not shown at all.
  await expect(card('نحاسيات').getByRole('cell').nth(3)).toHaveText(/(^|: )(منتج واحد|منتجان|3 منتجات)$/);
  await expect(card('أقمشة دامسكو').getByRole('cell').nth(3)).toHaveText('—');
  await expect(card('إكسسوارات تراثية').getByRole('cell').nth(3)).toHaveText('ينتظر منتجاً متوفراً ليظهر');
  // «غير مصنف» is a fixed row with its count: it has no edit, delete, switch or reorder control.
  await expect(strip).toContainText('غير مصنف');
  await expect(strip).toContainText(/منتج/);
  const uncategorized = await stripCount();
  expect(uncategorized).toBeGreaterThanOrEqual(2);
  await expect(strip.getByRole('button', /خيارات/)).toHaveCount(0);
  await expect(strip.getByRole('switch')).toHaveCount(0);

  // Add: «غير مصنف» and an existing name are refused with clear messages, then a new category is added last.
  await main.getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  await add.getByLabel('الاسم بالعربية').fill('غير مصنف');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add.getByRole('alert')).toHaveText('الاسم «غير مصنف» محجوز للمنتجات بلا تصنيف. اختر اسماً آخر.');
  await add.getByLabel('الاسم بالعربية').fill('نحاسيات');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add.getByRole('alert')).toHaveText('يوجد تصنيف بهذا الاسم مسبقاً.');
  await add.getByLabel('الاسم بالعربية').fill('فخاريات');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add).toHaveCount(0);
  // Toasts only inform: their one button is the plain close X.
  await expect(toast('أُضيف التصنيف «فخاريات».').getByRole('button')).toHaveCount(1);
  // A new category goes last.
  const pottery = cards.last();
  await expect(pottery).toContainText('فخاريات');
  await expect(pottery).toContainText('لا توجد منتجات');

  // Edit both names. A press anywhere on the row opens the window too.
  await placeOf(pottery).tap();
  const edit = screen.getByRole('dialog', 'تعديل التصنيف');
  await edit.getByLabel('الاسم بالعربية').fill('فخاريات دمشقية');
  await edit.getByLabel('الاسم بالإنجليزية (اختياري)').fill('Damascene Pottery');
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await expect(edit).toHaveCount(0);
  await expect(pottery).toContainText('فخاريات دمشقية');
  await expect(pottery).toContainText('Damascene Pottery');

  // Reorder mode changes nothing until «حفظ الترتيب»; «إلغاء» puts the order back.
  const enterReorder = () => main.getByRole('button', 'وضع إعادة الترتيب').tap();
  const reorder = main.getByRole('region', 'وضع إعادة الترتيب');
  await enterReorder();
  // The button that started it is gone, so the keyboard goes on at the first row that can move, and back to it at the end.
  await expect(reorder.getByRole('button', 'تحريك شناتي جلد للأسفل')).toBeFocused();
  await reorder.getByRole('button', 'تحريك نحاسيات للأعلى').tap();
  await expect(cards.first()).toContainText('نحاسيات');
  // The keyboard stays on the row that moved, and a screen reader hears its new place.
  await expect(reorder.getByRole('button', 'تحريك نحاسيات للأسفل')).toBeFocused();
  await expect(reorder.getByText(/^نحاسيات: المرتبة 1 من \d+$/)).toHaveCount(1);
  await reorder.getByRole('button', 'إلغاء').tap();
  await expect(main.getByRole('button', 'وضع إعادة الترتيب')).toBeFocused();
  await expect(cards.first()).toContainText('شناتي جلد');
  await browser.reload();
  await expect(cards.first()).toContainText('شناتي جلد', { timeout: 15_000 });

  await enterReorder();
  await reorder.getByRole('button', 'تحريك نحاسيات للأعلى').tap();
  await reorder.getByRole('button', 'حفظ الترتيب').tap();
  await expect(toast('تم حفظ ترتيب ظهور التصنيفات في المتجر.')).toBeVisible();
  await expect(cards.first()).toContainText('نحاسيات');
  await expect(placeOf(cards.first())).toHaveText('1');
  await browser.reload();
  await expect(cards.first()).toContainText('نحاسيات', { timeout: 15_000 });
  await expect(placeOf(card('شناتي جلد'))).toHaveText('2');

  // Delete with a move to another category: one confirmation moves the products, then deletes.
  await pressInRowMenu(screen, card('صناديق موزاييك'), 'حذف');
  const remove = screen.getByRole('dialog', /^حذف التصنيف /);
  await expect(remove).toContainText('يحتوي هذا التصنيف على منتجين. لا يُحذف أي منتج');
  await remove.getByLabel('نقل المنتجات (2) إلى').selectOption({ label: 'تحف صدفية (1)' });
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(remove).toHaveCount(0);
  await expect(card('صناديق موزاييك')).toHaveCount(0);
  // The keyboard goes on at the row beside the one that went.
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')).toMatch(/^خيارات /);
  await expect(card('تحف صدفية')).toContainText('3 منتجات');

  // Delete with the default move to «غير مصنف»: the strip's count grows by the moved products.
  await pressInRowMenu(screen, card('تحف صدفية'), 'حذف');
  await expect(remove.getByLabel('نقل المنتجات (3) إلى')).toHaveValue('');
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(remove).toHaveCount(0);
  await expect(card('تحف صدفية')).toHaveCount(0);
  await expect.poll(stripCount).toBe(uncategorized + 3);

  // An empty category deletes with a simple confirmation.
  await pressInRowMenu(screen, card('فخاريات دمشقية'), 'حذف');
  await expect(remove).toContainText('هذا التصنيف فارغ');
  await remove.getByRole('button', 'حذف التصنيف').tap();
  await expect(card('فخاريات دمشقية')).toHaveCount(0);

  // The count opens the category's products in the catalog.
  await card('نحاسيات').getByRole('button', '3 منتجات في نحاسيات: افتحها').tap();
  await expect(browser).toHaveURL(/\/products/);
  await expect(main.getByRole('row').filter({ hasText: 'صينية نحاس محفورة، دائرية 40 سم' })).toBeVisible({ timeout: 15_000 });

  // English reads left to right with 0-9 digits, and the strip keeps the fixed bucket's English name.
  await app.open('/categories');
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByRole('heading', 'Categories', { level: 1 })).toBeVisible({ timeout: 15_000 });
  expect(await browser.evaluate(() => document.documentElement.dir)).toBe('ltr');
  await expect(cards.first()).toContainText('Copperware');
  await expect(placeOf(cards.first())).toHaveText('1');
  await expect(strip).toContainText('Uncategorized');
  await expect(strip).toContainText(`${uncategorized + 3} products`);
  expect(await browser.evaluate(() => /[٠-٩]/.test(document.querySelector('main')?.textContent ?? ''))).toBe(false);
  await choosePreference(screen, 'Language', 'العربية');
});

// #324: the status switch. On a row it shows a category at once, asks before it hides one (owner, 2026-12-27) and
// reverts with an error toast when the save fails; in the window it is the same switch, wide and titled, saved with the form.
// It stays readable in light and dark without hover. Uses categories the test above keeps.
test('an admin shows and hides a category from its row and its window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const cards = rowsOf(main);
  const card = (name: string) => cards.filter({ hasText: name });
  const cardSwitch = (name: string) => card(name).getByRole('switch', `ظهور ${name} في المتجر`);
  const toast = (text: string | RegExp) => screen.getByRole('alert').filter({ hasText: text });
  const STATUS = 'ظهور التصنيف ومنتجاته للعملاء';
  const hide = screen.getByRole('dialog', /^إخفاء التصنيف /);
  // Contrast of the wide switch's title and of a card switch's icon against their own background,
  // read while the pointer rests elsewhere (no hover).
  const contrasts = () => browser.evaluate(async () => {
    // Half-way through a transition Chromium reports oklab(), which `parse` below does not read.
    await Promise.allSettled(document.getAnimations().filter((item) => item instanceof CSSTransition).map((item) => item.finished));
    // Chromium reports color-mix() results as color(srgb r g b / a) with 0-1 channels.
    const parse = (value: string) => {
      const numbers = value.match(/\d*\.?\d+/g)!.map(Number);
      const scale = value.startsWith('color(') ? 255 : 1;
      return { rgb: numbers.slice(0, 3).map((channel) => channel * scale), alpha: numbers[3] ?? 1 };
    };
    // The colour a translucent background shows: its layers composited over the first opaque ancestor.
    const backdrop = (element: Element) => {
      const layers: Array<{ rgb: number[]; alpha: number }> = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const layer = parse(getComputedStyle(node).backgroundColor);
        if (layer.alpha > 0) layers.push(layer);
        if (layer.alpha >= 1) break;
      }
      return layers.reduceRight((under, layer) => under.map((c, i) => layer.rgb[i] * layer.alpha + c * (1 - layer.alpha)), [255, 255, 255]);
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (colour: string, element: Element) => {
      const [a, b] = [luminance(parse(colour).rgb), luminance(backdrop(element))].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    };
    const switches = [...document.querySelectorAll<HTMLElement>('[role="switch"]')];
    const wide = switches.find((item) => item.getAttribute('aria-label') === 'ظهور التصنيف ومنتجاته للعملاء');
    const icons = switches.filter((item) => item.getAttribute('aria-label')?.endsWith(' في المتجر'));
    // The words of the wide switch, and the knob of a card switch on its track.
    const words = wide?.querySelector('span:not([aria-hidden])');
    const knob = (item: HTMLElement) => {
      const track = item.querySelector('[aria-hidden]')!;
      return ratio(getComputedStyle(track, '::before').backgroundColor, track);
    };
    // The weakest card switch, so an on and an off switch are both checked.
    return {
      wide: wide && words ? ratio(getComputedStyle(words).color, wide) : 0,
      icon: Math.min(...icons.map(knob)),
      iconStates: new Set(icons.map((item) => item.getAttribute('aria-checked'))).size,
    };
  });

  await app.open('/categories');
  await expect(main.getByRole('heading', 'إدارة التصنيفات', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // The card switch is the shared switch: its track is 38px and its state stands beside it, the row it is pressed on is 32px.
  // The heading shows before the cards load, so wait for one.
  await expect(cardSwitch('أقمشة دامسكو')).toBeVisible({ timeout: 15_000 });
  const cardSwitchBox = () => browser.evaluate(() => {
    const item = [...document.querySelectorAll('[role="switch"]')].find((node) => node.getAttribute('aria-label')?.startsWith('ظهور '))!;
    const track = item.querySelector('[aria-hidden]')!;
    return [Math.round(track.getBoundingClientRect().width), Math.round(item.getBoundingClientRect().height)];
  });
  expect(await cardSwitchBox()).toEqual([38, 32]);

  // Staff pickers keep a hidden category selectable and mark it «مخفي»: the delete dialog's move list.
  await pressInRowMenu(screen, card('شناتي جلد'), 'حذف');
  const remove = screen.getByRole('dialog', /^حذف التصنيف /);
  await expect(remove.getByLabel('نقل المنتجات (2) إلى')).toContainText('أقمشة دامسكو (مخفي) (2)');
  // Where the products go can hide them: that is said before it is confirmed (#404).
  await expect(remove.getByRole('status')).toHaveCount(0);
  await remove.getByLabel('نقل المنتجات (2) إلى').selectOption({ label: 'أقمشة دامسكو (مخفي) (2)' });
  await expect(remove.getByRole('status')).toHaveText('هذا التصنيف مخفي، فلن يرى العملاء هذه المنتجات بعد النقل.');
  await remove.getByRole('button', 'إلغاء').tap();
  await expect(remove).toHaveCount(0);
  await pressInRowMenu(screen, card('أقمشة دامسكو'), 'حذف');
  await expect(remove.getByRole('status')).toHaveText('هذه المنتجات مخفية الآن مع تصنيفها، وتبقى مخفية عن العملاء بعد النقل. يمكنك إظهار أي منتج منها من صفحة المنتجات.');
  // The same in a category that customers see: deleting a hidden one never puts a product back in the shop.
  await remove.getByLabel('نقل المنتجات (2) إلى').selectOption({ label: 'شناتي جلد (2)' });
  await expect(remove.getByRole('status')).toContainText('وتبقى مخفية عن العملاء بعد النقل.');
  await remove.getByRole('button', 'إلغاء').tap();
  await expect(remove).toHaveCount(0);

  // The card switch saves at once and keeps its state after a reload.
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'false');
  await cardSwitch('أقمشة دامسكو').tap();
  await expect(toast(/^عاد «أقمشة دامسكو» إلى المتجر، ويرى العملاء فيه الآن /)).toBeVisible();
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'true');
  await browser.reload();
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  // Hiding asks first, with the number of products that leave the store; the safe answer changes nothing.
  await cardSwitch('أقمشة دامسكو').tap();
  await expect(hide).toContainText('مع كل منتجاته: منتجان.');
  await hide.getByRole('button', 'إلغاء').tap();
  await expect(hide).toHaveCount(0);
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'true');
  await cardSwitch('أقمشة دامسكو').tap();
  await hide.getByRole('button', 'إخفاء التصنيف').tap();
  await expect(hide).toHaveCount(0);
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'false');
  await expect(toast('أُخفي «أقمشة دامسكو» عن العملاء مع كل منتجاته: منتجان.')).toBeVisible();

  // A failed save puts the switch back and says so in a toast whose only button is the close X.
  const updateRoute = '**/api/admin/categories/*';
  let failedSaves = 0;
  await browser.route(updateRoute, async (route) => {
    if (route.request.method !== 'PUT') {
      await route.continue();
      return;
    }
    failedSaves += 1;
    await route.fulfill({ status: 500, json: { message: 'Unable to update category right now.' } });
  });
  await cardSwitch('شناتي جلد').tap();
  await hide.getByRole('button', 'إخفاء التصنيف').tap();
  const failure = toast('تعذّر تحديث ظهور التصنيف.');
  await expect(failure).toBeVisible();
  await expect(failure.getByRole('button')).toHaveCount(1);
  await expect(cardSwitch('شناتي جلد')).toHaveAttribute('aria-checked', 'true');
  expect(failedSaves).toBe(1);
  await browser.unroute(updateRoute);
  await browser.reload();
  await expect(cardSwitch('شناتي جلد')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });

  // The add form: the wide switch, on by default, readable without hover; added off, the card shows it off.
  await main.getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  const addStatus = add.getByRole('switch', STATUS);
  await expect(addStatus).toHaveText('ظاهر للعملاء مع منتجاته');
  await expect(addStatus).toHaveAttribute('aria-checked', 'true');
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await addStatus.tap();
  await expect(addStatus).toHaveText('مخفي عن العملاء مع منتجاته');
  await add.getByLabel('الاسم بالعربية').fill('زجاجيات معشّقة');
  await expect(addStatus).toHaveAttribute('aria-checked', 'false');
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add).toHaveCount(0);
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'false');

  // The edit window: the same wide switch, saved only with its button.
  const glass = card('زجاجيات معشّقة');
  const edit = await editFrom(screen, glass);
  const editStatus = edit.getByRole('switch', STATUS);
  await expect(editStatus).toHaveAttribute('aria-checked', 'false');
  await editStatus.tap();
  await expect(editStatus).toHaveAttribute('aria-checked', 'true');
  await edit.getByRole('button', 'إلغاء').tap();
  await screen.getByRole('dialog', UNSAVED).getByRole('button', 'تجاهل التغييرات').tap();
  await expect(edit).toHaveCount(0);
  await browser.reload();
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 });
  await editFrom(screen, glass);
  await editStatus.tap();
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await expect(edit).toHaveCount(0);
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'true');
  await browser.reload();
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });

  // Hiding it in the window asks the same question when it is saved. The safe answer goes back to the form as it was,
  // and what the server refuses is said there, at its field.
  await editFrom(screen, glass);
  await edit.getByLabel('الاسم بالعربية').fill('شناتي جلد');
  await editStatus.tap();
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await expect(hide).toContainText('هو فارغ، فلا يخرج معه أي منتج من المتجر.');
  await hide.getByRole('button', 'إلغاء').tap();
  await expect(edit.getByLabel('الاسم بالعربية')).toHaveValue('شناتي جلد');
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await hide.getByRole('button', 'إخفاء التصنيف').tap();
  await expect(edit.getByRole('alert')).toHaveText('يوجد تصنيف بهذا الاسم مسبقاً.');
  await expect(edit.getByLabel('الاسم بالعربية')).toBeFocused();
  await edit.getByLabel('الاسم بالعربية').fill('زجاجيات معشّقة');
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await hide.getByRole('button', 'إخفاء التصنيف').tap();
  await expect(edit).toHaveCount(0);
  await expect(hide).toHaveCount(0);
  await expect(toast('أُخفي «زجاجيات معشّقة» عن العملاء.')).toBeVisible();
  await cardSwitch('زجاجيات معشّقة').tap();
  await expect(toast('أصبح «زجاجيات معشّقة» ظاهراً، لكن العملاء لا يرونه حتى يتوفر فيه منتج.')).toBeVisible();
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'true');

  // Dark: the wide switch and the card switches stay readable without hover, on and off.
  const pageTheme = () => browser.evaluate(() => document.documentElement.dataset.colorMode);
  await choosePreference(screen, 'المظهر', 'داكن');
  await expect.poll(pageTheme).toBe('dark');
  expect((await contrasts()).iconStates).toBe(2);
  await expect.poll(async () => (await contrasts()).icon, { message: 'the knob of a card switch should stand out in dark' }).toBeGreaterThanOrEqual(3);
  await editFrom(screen, glass);
  await expect(editStatus).toHaveAttribute('aria-checked', 'true');
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await editStatus.tap();
  await edit.getByLabel('الاسم بالعربية').tap();
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await edit.getByRole('button', 'إلغاء').tap();
  await screen.getByRole('dialog', UNSAVED).getByRole('button', 'تجاهل التغييرات').tap();
  await expect(edit).toHaveCount(0);
  await choosePreference(screen, 'المظهر', 'فاتح');
  await expect.poll(pageTheme).toBe('light');
  expect((await contrasts()).icon).toBeGreaterThanOrEqual(3);

  // Leave the seed as it was.
  await pressInRowMenu(screen, glass, 'حذف');
  await remove.getByRole('button', 'حذف التصنيف').tap();
  await expect(card('زجاجيات معشّقة')).toHaveCount(0);

  // The hidden category goes, and its products stay hidden in the visible one that takes them. It is one made here:
  // request-category.e2e.ts needs every seeded one that a branch suggests.
  await browser.evaluate(async (token: string) => {
    const post = async (path: string, body: object) => {
      const response = await fetch(path, {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token }, body: JSON.stringify(body),
      });
      if (response.status !== 201) throw new Error(`${path}: ${response.status}`);
      return (await response.json()).data;
    };
    const { category } = await post('/api/admin/categories', { name: 'سجاد يدوي', name_en: 'Handmade Rugs', is_active: false });
    for (const [name, name_en] of [['سجادة صوف حمراء', 'Red Wool Rug'], ['سجادة صوف زرقاء', 'Blue Wool Rug']]) {
      await post('/api/admin/products', { name, name_en, price: 90, quantity: 20, category_id: category.id });
    }
  }, await staffXsrfToken(browser));
  await browser.reload();
  await expect(cardSwitch('سجاد يدوي')).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 });
  await pressInRowMenu(screen, card('سجاد يدوي'), 'حذف');
  await remove.getByLabel('نقل المنتجات (2) إلى').selectOption({ label: 'شناتي جلد (2)' });
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(toast('حُذف التصنيف «سجاد يدوي»، ونُقل إلى «شناتي جلد» منتجان. يبقى المنقول مخفياً عن العملاء حتى تُظهره من صفحة المنتجات.')).toBeVisible();
  await expect(card('شناتي جلد')).toContainText('4 منتجات');
});

// #179: the keyboard enters the dialog, and typed text never goes without a question.
test('#179 the add dialog takes the keyboard, and asks before it drops typed text', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/categories');
  const open = screen.getByRole('main').getByRole('button', 'إضافة تصنيف');
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  const question = screen.getByRole('dialog', UNSAVED);
  const name = add.getByLabel('الاسم بالعربية');
  const openByKeyboard = async () => {
    await open.focus();
    await browser.keyboard.press('Enter');
    await expect(add).toBeFocused();
  };

  // Tab goes round the dialog's six controls and never reaches the page behind it.
  await openByKeyboard();
  for (const next of ['إغلاق النافذة', null, null, /^ظهور التصنيف/, 'إلغاء', 'إضافة التصنيف', 'إغلاق النافذة']) {
    await browser.keyboard.press('Tab');
    if (next) await expect(add.getByRole(next instanceof RegExp ? 'switch' : 'button', next)).toBeFocused();
  }
  // Untouched, it closes at once and hands the focus back.
  await browser.keyboard.press('Escape');
  await expect(add).toHaveCount(0);
  await expect(question).toHaveCount(0);
  await expect(open).toBeFocused();

  const ways: Record<string, () => Promise<unknown>> = {
    Escape: () => browser.keyboard.press('Escape'),
    backdrop: async () => {
      await browser.mouse.move(12, 300);
      await browser.mouse.down();
      await browser.mouse.up();
    },
    X: () => add.getByRole('button', 'إغلاق النافذة').tap(),
    cancel: () => add.getByRole('button', 'إلغاء').tap(),
  };
  for (const close of Object.values(ways)) {
    await openByKeyboard();
    await name.fill('فخار');
    await close();
    await expect(question.getByRole('button', 'متابعة التعديل')).toBeFocused();
    await expect(add).toBeHidden();
    await browser.keyboard.press('Escape');
    await expect(name).toHaveValue('فخار');
    await expect(question).toHaveCount(0);

    await close();
    await question.getByRole('button', 'تجاهل التغييرات').tap();
    await expect(add).toHaveCount(0);
    await expect(question).toHaveCount(0);
    await expect(open).toBeFocused();
  }
});

test('#179 leaving the page asks before it drops an order that is not saved', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/categories');
  const main = screen.getByRole('main');
  const question = screen.getByRole('dialog', UNSAVED);
  const coupons = screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'الكوبونات');
  const search = main.getByRole('searchbox', 'ابحث في التصنيفات');
  const reorder = main.getByRole('region', 'وضع إعادة الترتيب');

  // The order is made of all categories, whatever was searched before it.
  await search.fill('نحاسيات');
  await expect(rowsOf(main)).toHaveCount(1);
  await expect(placeOf(rowsOf(main).first())).not.toHaveText('');
  await main.getByRole('button', 'وضع إعادة الترتيب').tap();
  await expect.poll(() => rowsOf(main).count()).toBeGreaterThan(3);
  const second = (await rowsOf(main).nth(1).getByRole('button', /للأعلى$/).getAttribute('aria-label'))!;
  await reorder.getByRole('button', second).tap();
  await expect(rowsOf(main).first().getByRole('button', second)).toBeDisabled();

  await coupons.tap();
  await question.getByRole('button', 'متابعة التعديل').tap();
  await expect(browser).toHaveURL(/\/categories$/);
  await expect(rowsOf(main).first().getByRole('button', second)).toBeDisabled();

  await coupons.tap();
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(browser).toHaveURL(/\/coupons$/);
  await expect(question).toHaveCount(0);
  await expect(screen.getByRole('heading', 'الكوبونات', { level: 1 })).toBeVisible();

  // An order that was only looked at goes without a question.
  await app.open('/categories');
  await main.getByRole('button', 'وضع إعادة الترتيب').tap();
  await coupons.tap();
  await expect(browser).toHaveURL(/\/coupons$/);
});

test('#179 a refused name is read with its field, which takes the focus', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/categories');
  await screen.getByRole('main').getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  const name = add.getByLabel('الاسم بالعربية');
  // The server refuses this one, while the field is still disabled for the request.
  await name.fill('غير مصنف');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(name).toBeFocused();
  expect(await browser.evaluate(() => document.activeElement!.getAttribute('aria-describedby')!
    .split(' ').map((id) => document.getElementById(id)!.textContent).join(' '))).toContain('محجوز للمنتجات بلا تصنيف');
});

test('a list that could not be read again after a change says so above the old one', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const address = /\/api\/admin\/categories(\?|$)/;
  let saved = false;
  await browser.route(address, async (route) => {
    if (route.request.method === 'POST') {
      saved = true;
      await route.fulfill({ status: 201, json: { data: { category: { id: 99_001, name: 'E2E علب', is_active: true, products_count: 0 } } } });
    } else if (saved) await route.fulfill({ status: 503, json: {} });
    else await route.continue();
  });
  await app.open('/categories');
  await expect(rowsOf(main).first()).toBeVisible({ timeout: 15_000 });
  const rows = await rowsOf(main).count();
  await main.getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  await add.getByLabel('الاسم بالعربية').fill('E2E علب');
  await add.getByRole('button', 'إضافة التصنيف').tap();

  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل التصنيفات' });
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(rowsOf(main)).toHaveCount(rows);
  await browser.unroute(address);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(failure).toHaveCount(0);
});
