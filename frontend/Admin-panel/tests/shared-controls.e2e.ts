import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';
import { couponAction, couponRow } from '../../tests/support/couponsPage.mjs';

// #179: the controls every staff page shares (src/components/ui, a copy in each staff app).
const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('the products table stays on the page it was turned to, and still searches', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/products');
  const main = screen.getByRole('main');
  const position = main.getByText(/^\d+ من \d+$/);
  await main.getByRole('button', 'الصفحة التالية').tap();
  await expect(position).toHaveText(/^2 من \d+$/);

  const search = main.getByRole('searchbox', 'بحث عن منتج أو رمز QR…');
  const rows = main.getByRole('table').getByRole('row');
  await search.fill('لا يوجد منتج بهذا الاسم');
  await expect(main.getByText(/^2 من \d+$/)).toHaveCount(0);
  await expect(rows.filter({ has: screen.getByRole('button', 'خيارات') })).toHaveCount(0);
  await main.getByRole('button', /مسح الفلاتر/).tap();
  await expect(search).toHaveValue('');
  await expect(position).toHaveText(/^1 من \d+$/);
  await expect(rows.filter({ has: screen.getByRole('button', 'خيارات') }).first()).toBeVisible();
});

test('the table pager stays inside a small screen', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/products');
  await expect(screen.getByRole('main').getByLabel('عدد الصفوف في الصفحة')).toBeVisible();
  for (const width of [360, 320]) {
    await browser.setViewport({ width, height: 780 });
    const outside = await browser.evaluate(() => {
      const select = document.querySelector('main select[aria-label="عدد الصفوف في الصفحة"]')!;
      const next = document.querySelector('main button[aria-label="الصفحة التالية"]')!;
      const last = document.querySelector('main button[aria-label="الصفحة الأخيرة"]')!;
      const first = document.querySelector('main button[aria-label="الصفحة الأولى"]')!;
      return {
        select: select.getBoundingClientRect().height,
        cut: [select, next, last, first].filter((item) => {
          const box = item.getBoundingClientRect();
          return box.left < 0 || box.right > window.innerWidth;
        }).map((item) => item.getAttribute('aria-label')),
      };
    });
    expect(outside).toEqual({ select: 32, cut: [] });
  }
});

test('a tab strip has one Tab stop, and its arrows go the way they point', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/products');
  // The product form has tabs only where its two parts do not fit side by side.
  await browser.setViewport({ width: 900, height: 800 });
  await screen.getByRole('main').getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  const photos = intake.getByRole('tab', 'الصور والمشهد');
  const facts = intake.getByRole('tab', 'المعلومات');
  await expect(photos).toHaveAttribute('aria-selected', 'true');
  await expect(photos).toHaveAttribute('tabindex', '0');
  await expect(facts).toHaveAttribute('tabindex', '-1');

  await photos.focus();
  for (const [key, tab] of [['ArrowLeft', facts], ['ArrowRight', photos], ['End', facts], ['Home', photos]] as const) {
    await browser.keyboard.press(key);
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
  // The tab after the selected one is not a stop: Tab goes into the panel.
  await browser.keyboard.press('Tab');
  await expect(facts).not.toBeFocused();
  await expect(photos).toHaveAttribute('aria-selected', 'true');
});

test('a busy button keeps the keyboard and sends one request', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/coupons');
  let sent = 0;
  let answer = () => {};
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  await browser.route(/\/api\/admin\/coupons\/\w+\/\d+$/, async (route) => {
    sent += 1;
    await answered;
    await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
  });
  const row = couponRow(screen.getByRole('main'), 'BASKET12');
  await couponAction(screen, row, 'حذف');
  const remove = screen.getByRole('dialog', 'حذف الكوبون').getByRole('button', 'حذف', { exact: true });
  await remove.focus();
  await browser.keyboard.press('Enter');
  await expect(remove).toHaveAttribute('aria-busy', 'true');
  await browser.keyboard.press('Enter');
  await browser.evaluate(() => (document.activeElement as HTMLElement).click());
  // The browser takes the focus off a disabled button a frame later, so look after a pause.
  await wait(300);
  expect(sent).toBe(1);
  await expect(remove).toBeFocused();
  answer();
  await expect(remove).toHaveCount(0);
  await expect(row.getByRole('button', 'إجراءات BASKET12')).toBeFocused();
});

test('a choice’s error text is read with its field', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/stores');
  await screen.getByRole('main').getByRole('button', /إضافة متجر/).tap();
  const form = screen.getByRole('dialog');
  await form.getByRole('button', 'إضافة المتجر').tap();
  const manager = form.getByRole('combobox', /مدير المتجر/);
  await expect(manager).toHaveAttribute('aria-invalid', 'true');
  const read = await browser.evaluate(() => {
    const field = document.querySelector('[role="dialog"] select[name="managerId"]')!;
    return (field.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
  });
  expect(read).toMatch(/مدير/);
});

test('a page that could not load says why once, and its button asks again', { session: 'admin' }, async ({ app, browser, screen }) => {
  let down = true;
  await browser.route(/\/api\/admin\/categories(\?|$)/, (route) => (down
    ? route.fulfill({ status: 500, json: { message: 'SQLSTATE[HY000]' } })
    : route.continue()));
  await app.open('/categories');
  const main = screen.getByRole('main');
  const card = main.getByRole('alert');
  await expect(card).toContainText('تعذّر تحميل التصنيفات');
  await expect(card).not.toContainText('SQLSTATE');
  await expect(card.getByRole('button', 'إعادة المحاولة')).toBeVisible();

  await choosePreference(screen, 'اللغة', 'English');
  await expect(card).toContainText('Could not load categories');
  const again = card.getByRole('button', 'Try again');
  await expect(again).toBeVisible();
  expect(await browser.evaluate(() => document.querySelector('main [role="alert"] button')!.getBoundingClientRect().height)).toBe(40);

  await again.tap();
  await expect(card).toContainText('Could not load categories');
  down = false;
  await again.tap();
  await expect(card).toHaveCount(0);
  await expect(main.getByTestId(/^category-row-/).first()).toBeVisible();
});

test('typed text and hints never run under the magnifier of a search field', { session: 'admin' }, async ({ app, browser, screen }) => {
  // The icon stays on the page's side while the text follows its own language, so both ends need the room.
  for (const path of ['/daily-log', '/orders', '/categories']) {
    await app.open(path);
    const search = screen.getByRole('main').getByRole('searchbox').first();
    await expect(search).toBeVisible();
    for (const text of ['', 'Damascus Lantern', 'صندوق خشبي']) {
      await search.fill(text);
      await expect(search).toHaveValue(text);
      const room = await browser.evaluate(() => {
        const field = document.querySelector('main input[type="search"]')!;
        const box = field.getBoundingClientRect();
        const icon = field.parentElement!.querySelector('svg')!.getBoundingClientRect();
        const style = getComputedStyle(field);
        const right = icon.left + icon.width / 2 > box.left + box.width / 2;
        const covered = right ? box.right - icon.left : icon.right - box.left;
        return parseFloat(right ? style.paddingRight : style.paddingLeft) - covered;
      });
      expect(room, `${path} «${text}»`).toBeGreaterThan(0);
    }
  }
});
