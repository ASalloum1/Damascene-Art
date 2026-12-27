import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';

// Seeded by backend/database/seeders/E2ECategoriesSeeder.php, in saved order:
// شناتي جلد (2 products), نحاسيات (3), صناديق موزاييك (2), أقمشة دامسكو
// (inactive, 2), تحف صدفية (1), إكسسوارات تراثية (empty), then the catalog
// seed's categories; two products have no category («غير مصنف»).
// Approved design: feat/278-categories @ 11af3815 (#278, spec #320).
test('an admin adds, edits, reorders and deletes categories without losing a product', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const cards = main.getByRole('article');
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

  // Cards follow the saved order with #1, #2… and count every product, the inactive category's too.
  await expect(cards.first()).toContainText('شناتي جلد');
  await expect(cards.first()).toContainText('#1');
  await expect(card('نحاسيات')).toContainText('#2');
  await expect(card('نحاسيات')).toContainText('3 منتجات');
  await expect(card('أقمشة دامسكو')).toContainText('منتجان');
  await expect(card('أقمشة دامسكو').getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(card('تحف صدفية')).toContainText('بدون اسم إنجليزي');
  await expect(card('إكسسوارات تراثية')).toContainText('لا توجد منتجات');
  // «غير مصنف» is a fixed strip with its count: it has no edit, delete, switch or reorder control.
  await expect(strip).toContainText('غير مصنف');
  await expect(strip).toContainText(/منتج/);
  const uncategorized = await stripCount();
  expect(uncategorized).toBeGreaterThanOrEqual(2);
  await expect(strip.getByRole('button', /تعديل|حذف/)).toHaveCount(0);
  await expect(strip.getByRole('switch')).toHaveCount(0);

  // Add: «غير مصنف» and an existing name are refused with clear messages, then a new category is added last.
  await main.getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('غير مصنف');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add.getByRole('alert')).toHaveText('الاسم «غير مصنف» محجوز للمنتجات بلا تصنيف. اختر اسماً آخر.');
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('نحاسيات');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add.getByRole('alert')).toHaveText('يوجد تصنيف بهذا الاسم مسبقاً.');
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('فخاريات');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add).toHaveCount(0);
  // Toasts only inform: their one button is the plain close X.
  await expect(toast('أُضيف التصنيف «فخاريات».').getByRole('button')).toHaveCount(1);
  // A new category goes last; the card keeps its place while its form is open.
  const pottery = cards.last();
  await expect(pottery).toContainText('فخاريات');
  await expect(pottery).toContainText('لا توجد منتجات');

  // Edit both names on the card itself.
  await pottery.getByRole('button', 'تعديل').tap();
  await pottery.getByLabel('الاسم بالعربية').fill('فخاريات دمشقية');
  await pottery.getByLabel('الاسم بالإنجليزية (اختياري)').fill('Damascene Pottery');
  await pottery.getByRole('button', 'حفظ').tap();
  await expect(pottery).toContainText('فخاريات دمشقية');
  await expect(pottery).toContainText('Damascene Pottery');

  // Reorder mode changes nothing until «حفظ الترتيب»; «إلغاء» puts the order back.
  const enterReorder = () => main.getByRole('button', 'وضع إعادة الترتيب').tap();
  const reorder = main.getByRole('region', 'وضع إعادة الترتيب');
  await enterReorder();
  await reorder.getByRole('button', 'تحريك نحاسيات للأعلى').tap();
  await expect(reorder.getByRole('button', /^اسحب /).first()).toHaveAttribute('aria-label', 'اسحب نحاسيات');
  await reorder.getByRole('button', 'إلغاء').tap();
  await expect(cards.first()).toContainText('شناتي جلد');
  await browser.reload();
  await expect(cards.first()).toContainText('شناتي جلد', { timeout: 15_000 });

  await enterReorder();
  await reorder.getByRole('button', 'تحريك نحاسيات للأعلى').tap();
  await reorder.getByRole('button', 'حفظ الترتيب').tap();
  await expect(toast('تم حفظ ترتيب ظهور التصنيفات في المتجر.')).toBeVisible();
  await expect(cards.first()).toContainText('نحاسيات');
  await expect(cards.first()).toContainText('#1');
  await browser.reload();
  await expect(cards.first()).toContainText('نحاسيات', { timeout: 15_000 });
  await expect(card('شناتي جلد')).toContainText('#2');

  // Delete with a move to another category: one confirmation moves the products, then deletes.
  await card('صناديق موزاييك').getByRole('button', 'حذف').tap();
  const remove = screen.getByRole('dialog', 'حذف التصنيف');
  await expect(remove).toContainText('يحتوي هذا التصنيف حالياً على منتجين.');
  await remove.getByLabel('نقل المنتجات (2) إلى').selectOption({ label: 'تحف صدفية (1)' });
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(remove).toHaveCount(0);
  await expect(card('صناديق موزاييك')).toHaveCount(0);
  await expect(card('تحف صدفية')).toContainText('3 منتجات');

  // Delete with the default move to «غير مصنف»: the strip's count grows by the moved products.
  await card('تحف صدفية').getByRole('button', 'حذف').tap();
  await expect(remove.getByLabel('نقل المنتجات (3) إلى')).toHaveValue('');
  await remove.getByRole('button', 'نقل المنتجات وحذف التصنيف').tap();
  await expect(remove).toHaveCount(0);
  await expect(card('تحف صدفية')).toHaveCount(0);
  await expect.poll(stripCount).toBe(uncategorized + 3);

  // An empty category deletes with a simple confirmation.
  await card('فخاريات دمشقية').getByRole('button', 'حذف').tap();
  await expect(remove).toContainText('فارغ (0 منتجات)');
  await remove.getByRole('button', 'حذف التصنيف').tap();
  await expect(card('فخاريات دمشقية')).toHaveCount(0);

  // The count opens the category's products in the catalog.
  await card('نحاسيات').getByRole('button', '3 منتجات').tap();
  await expect(browser).toHaveURL(/\/products/);
  await expect(main.getByRole('row').filter({ hasText: 'صينية نحاس محفورة، دائرية 40 سم' })).toBeVisible({ timeout: 15_000 });

  // English reads left to right with 0-9 digits, and the strip keeps the fixed bucket's English name.
  await app.open('/categories');
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByRole('heading', 'Categories', { level: 1 })).toBeVisible({ timeout: 15_000 });
  expect(await browser.evaluate(() => document.documentElement.dir)).toBe('ltr');
  await expect(cards.first()).toContainText('Copperware');
  await expect(cards.first()).toContainText('#1');
  await expect(strip).toContainText('Uncategorized');
  await expect(strip).toContainText(`${uncategorized + 3} products`);
  expect(await browser.evaluate(() => /[٠-٩]/.test(document.querySelector('main')?.textContent ?? ''))).toBe(false);
  await choosePreference(screen, 'Language', 'العربية');
});

// #324: the status switch. On a card it saves at once and reverts with an error toast when the save
// fails; in the add and edit forms it is the same switch, wide and titled, saved with the form.
// It stays readable in light and dark without hover. Uses categories the test above keeps.
test('an admin turns a category on and off from its card and its forms', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const cards = main.getByRole('article');
  const card = (name: string) => cards.filter({ hasText: name });
  const cardSwitch = (name: string) => card(name).getByRole('switch', `ظهور ${name} في المتجر`);
  const toast = (text: string) => screen.getByRole('alert').filter({ hasText: text });
  const STATUS = 'مفعّل (يظهر هو ومنتجاته في المتجر)';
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
    const wide = switches.find((item) => item.getAttribute('aria-label') === 'مفعّل (يظهر هو ومنتجاته في المتجر)');
    const icons = switches.filter((item) => item.getAttribute('aria-label')?.startsWith('ظهور '));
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

  // Staff pickers keep an inactive category selectable and mark it «موقف»: the delete dialog's move list.
  await card('شناتي جلد').getByRole('button', 'حذف').tap();
  const remove = screen.getByRole('dialog', 'حذف التصنيف');
  await expect(remove.getByLabel('نقل المنتجات (2) إلى')).toContainText('أقمشة دامسكو (موقف) (2)');
  await remove.getByRole('button', 'إلغاء').tap();
  await expect(remove).toHaveCount(0);

  // The card switch saves at once and keeps its state after a reload.
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'false');
  await cardSwitch('أقمشة دامسكو').tap();
  await expect(toast('تم تحديث التصنيف «أقمشة دامسكو».')).toBeVisible();
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'true');
  await browser.reload();
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  await cardSwitch('أقمشة دامسكو').tap();
  await expect(cardSwitch('أقمشة دامسكو')).toHaveAttribute('aria-checked', 'false');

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
  await expect(addStatus).toHaveText(STATUS);
  await expect(addStatus).toHaveAttribute('aria-checked', 'true');
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await addStatus.tap();
  await add.getByLabel('الاسم بالعربية (مطلوب)').fill('زجاجيات معشّقة');
  await expect(addStatus).toHaveAttribute('aria-checked', 'false');
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(add).toHaveCount(0);
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'false');

  // The edit form: the same wide switch, saved only with «حفظ». A new category goes last, and the
  // card is found by place because its form shows the name in an input, not as text.
  const glass = cards.last();
  await expect(glass).toContainText('زجاجيات معشّقة');
  await glass.getByRole('button', 'تعديل').tap();
  const editStatus = glass.getByRole('switch', STATUS);
  await expect(editStatus).toHaveAttribute('aria-checked', 'false');
  await editStatus.tap();
  await glass.getByLabel('الاسم بالعربية').tap();
  await browser.reload();
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 });
  await glass.getByRole('button', 'تعديل').tap();
  await editStatus.tap();
  await glass.getByRole('button', 'حفظ').tap();
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'true');
  await browser.reload();
  await expect(cardSwitch('زجاجيات معشّقة')).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });

  // Dark: the wide switch and the card switches stay readable without hover, on and off.
  const pageTheme = () => browser.evaluate(() => document.querySelector('main [data-theme]')?.getAttribute('data-theme'));
  await choosePreference(screen, 'المظهر', 'داكن');
  await expect.poll(pageTheme).toBe('dark');
  expect((await contrasts()).iconStates).toBe(2);
  await expect.poll(async () => (await contrasts()).icon, { message: 'the knob of a card switch should stand out in dark' }).toBeGreaterThanOrEqual(3);
  await glass.getByRole('button', 'تعديل').tap();
  await expect(editStatus).toHaveAttribute('aria-checked', 'true');
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await editStatus.tap();
  await glass.getByLabel('الاسم بالعربية').tap();
  expect((await contrasts()).wide).toBeGreaterThanOrEqual(4.5);
  await glass.getByRole('button', 'إلغاء').tap();
  await choosePreference(screen, 'المظهر', 'فاتح');
  await expect.poll(pageTheme).toBe('light');
  expect((await contrasts()).icon).toBeGreaterThanOrEqual(3);

  // Leave the seed as it was.
  await glass.getByRole('button', 'حذف').tap();
  await remove.getByRole('button', 'حذف التصنيف').tap();
  await expect(card('زجاجيات معشّقة')).toHaveCount(0);
});

// #179: the keyboard enters the dialog, and typed text never goes without a question.
const UNSAVED = 'تغييرات غير محفوظة';
test('#179 the add dialog takes the keyboard, and asks before it drops typed text', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/categories');
  const open = screen.getByRole('main').getByRole('button', 'إضافة تصنيف');
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  const question = screen.getByRole('dialog', UNSAVED);
  const name = add.getByLabel('الاسم بالعربية (مطلوب)');
  const openByKeyboard = async () => {
    await open.focus();
    await browser.keyboard.press('Enter');
    await expect(add).toBeFocused();
  };

  // Tab goes round the dialog's six controls and never reaches the page behind it.
  await openByKeyboard();
  for (const next of ['إغلاق النافذة', null, null, /^مفعّل/, 'إلغاء', 'إضافة التصنيف', 'إغلاق النافذة']) {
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

test('#179 leaving the page asks before it drops a card’s typed name', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/categories');
  const main = screen.getByRole('main');
  const question = screen.getByRole('dialog', UNSAVED);
  const coupons = screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'الكوبونات');
  await main.getByRole('article').first().getByRole('button', 'تعديل').tap();
  const name = main.getByLabel('الاسم بالعربية');
  await name.fill('اسم لم يُحفظ');

  await coupons.tap();
  await question.getByRole('button', 'متابعة التعديل').tap();
  await expect(browser).toHaveURL(/\/categories$/);
  await expect(name).toHaveValue('اسم لم يُحفظ');

  await coupons.tap();
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(browser).toHaveURL(/\/coupons$/);
  await expect(question).toHaveCount(0);
});

test('#179 a search or the reorder mode asks before it closes a card with a typed name', { session: 'admin' }, async ({ app, screen }) => {
  await app.open('/categories');
  const main = screen.getByRole('main');
  const question = screen.getByRole('dialog', UNSAVED);
  const search = main.getByRole('searchbox', 'ابحث في التصنيفات');
  const name = main.getByLabel('الاسم بالعربية');
  await main.getByRole('article').filter({ hasText: 'شناتي جلد' }).getByRole('button', 'تعديل').tap();
  await name.fill('اسم لم يُحفظ');

  // The card still matches, so nothing would be lost.
  await search.fill('شناتي');
  await expect(main.getByRole('article')).toHaveCount(1);
  await expect(question).toHaveCount(0);
  await expect(name).toHaveValue('اسم لم يُحفظ');

  await search.fill('نحاسيات');
  await question.getByRole('button', 'متابعة التعديل').tap();
  await expect(search).toHaveValue('شناتي');
  await expect(name).toHaveValue('اسم لم يُحفظ');

  await main.getByRole('button', 'وضع إعادة الترتيب').tap();
  await question.getByRole('button', 'متابعة التعديل').tap();
  await expect(name).toHaveValue('اسم لم يُحفظ');

  await search.fill('نحاسيات');
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(search).toHaveValue('نحاسيات');
  await expect(main.getByRole('article')).toHaveCount(1);
  await expect(main.getByRole('article')).toContainText('نحاسيات');

  // With nothing typed, neither asks.
  await search.fill('');
  await main.getByRole('article').first().getByRole('button', 'تعديل').tap();
  await main.getByRole('button', 'وضع إعادة الترتيب').tap();
  await expect(main.getByRole('region', 'وضع إعادة الترتيب')).toBeVisible();
  await expect(question).toHaveCount(0);
});

test('#179 a refused name is read with its field, which takes the focus', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/categories');
  await screen.getByRole('main').getByRole('button', 'إضافة تصنيف').tap();
  const add = screen.getByRole('dialog', 'إضافة تصنيف جديد');
  const name = add.getByLabel('الاسم بالعربية (مطلوب)');
  // The server refuses this one, while the field is still disabled for the request.
  await name.fill('غير مصنف');
  await add.getByRole('button', 'إضافة التصنيف').tap();
  await expect(name).toBeFocused();
  expect(await browser.evaluate(() => document.activeElement!.getAttribute('aria-describedby')!
    .split(' ').map((id) => document.getElementById(id)!.textContent).join(' '))).toContain('محجوز للمنتجات بلا تصنيف');
});
