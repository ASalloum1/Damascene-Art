import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';

// The surface, head and foot of the open dialog whose title starts with `name` (#404). browser.evaluate sends this
// function as source text, so it must stay self-contained.
function dialogLook(name: string) {
  const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"]')].find((element) =>
    element.checkVisibility()
    && document.getElementById(element.getAttribute('aria-labelledby') ?? '')?.textContent?.trim().startsWith(name))!;
  const box = getComputedStyle(dialog);
  const own = (colour: string) => (colour === 'rgba(0, 0, 0, 0)' ? box.backgroundColor : colour);
  const head = getComputedStyle(dialog.querySelector('[data-staff-dialog-header]')!);
  const foot = getComputedStyle(dialog.querySelector('[data-staff-dialog-footer]')!);
  return {
    surface: box.backgroundColor,
    head: own(head.backgroundColor) === box.backgroundColor && head.borderTopWidth === '0px' && box.borderTopWidth === '0px' ? 'plain' : 'painted',
    foot: { background: own(foot.backgroundColor), line: `${foot.borderTopWidth} ${foot.borderTopStyle} ${foot.borderTopColor}` },
    clips: box.overflowY !== 'visible',
  };
}

async function openInspectedParcel({ app, browser, screen }) {
  await app.open('/daily-log');
  const main = screen.getByRole('main');
  const date = main.getByLabel('التاريخ');
  await expect(date).toBeVisible({ timeout: 15_000 });
  // E2ERefusedParcelsSeeder receives this order on a historical day with an explicit zero.
  const { day, reference } = await browser.evaluate(async () => {
    const { data } = await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json();
    const order = data.orders.find(order => order.items.some(item => item.product_name === 'Inspected Parcel Plate'));
    return {
      day: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Damascus' }).format(new Date(order.refusal.received_at)),
      reference: order.order_number,
    };
  });
  await date.fill(day.split('-').reverse().join('/'));
  const parcel = main.getByRole('row').filter({ hasText: 'Inspected Parcel Plate' });
  const unpaid = 'لم ندفع شيئاً للمندوب';
  await expect(parcel).toContainText(unpaid);

  async function correct(amount: string, reason: string) {
    await parcel.getByRole('button').tap();
    const action = 'تصحيح مبلغ المندوب';
    await screen.getByTestId('entry-panel').getByRole('button', action).tap();
    const dialog = screen.getByRole('dialog', action);
    await dialog.getByLabel('المبلغ المصحح').fill(amount);
    await dialog.getByLabel('سبب التصحيح').fill(reason);
    await dialog.getByRole('button', 'حفظ التصحيح').tap();
    await expect(dialog).toHaveCount(0);
  }

  return { main, day, reference, parcel, unpaid, correct };
}

// The panel of a refused parcel against the correction dialog it opens (the shared Modal),
// in light and dark. Nothing is saved.
async function compareWithCorrection({ app, browser, screen }) {
  const { parcel } = await openInspectedParcel({ app, browser, screen });
  const looks = [];
  // A reload closes any open popup, so the header menu can switch the theme back.
  const restoreLight = async () => {
    await browser.reload();
    await choosePreference(screen, 'المظهر', 'فاتح');
  };
  try {
    for (const theme of ['فاتح', 'داكن']) {
      await choosePreference(screen, 'المظهر', theme);
      await parcel.getByRole('button').tap();
      const details = screen.getByTestId('entry-panel');
      const action = details.getByRole('button', 'تصحيح مبلغ المندوب');
      await expect(action).toBeVisible();
      const mine = await browser.evaluate(dialogLook, 'طرد مرفوض');
      await action.tap();
      const correction = screen.getByRole('dialog', 'تصحيح مبلغ المندوب');
      await expect(correction.getByLabel('المبلغ المصحح')).toBeVisible();
      const reference = await browser.evaluate(dialogLook, 'تصحيح مبلغ المندوب');
      await correction.getByRole('button', 'إلغاء').tap();
      await expect(correction).toHaveCount(0);
      looks.push({ theme, mine, reference });
    }
  } catch (error) {
    // Restore what later tests expect without replacing the real failure.
    await restoreLight().catch(() => undefined);
    throw error;
  }
  await restoreLight();
  return looks;
}

test('the panel of a parcel has the head and the foot of the correction dialog', { session: 'admin' }, async ({ app, browser, screen }) => {
  for (const { theme, mine, reference } of await compareWithCorrection({ app, browser, screen })) {
    // One surface with a thin line over the buttons (#404).
    expect.soft(mine.surface, theme).toBe(reference.surface);
    expect.soft(mine.foot, theme).toEqual(reference.foot);
    expect.soft(mine.foot.line, theme).toMatch(/^1px solid /);
    expect.soft(mine.head, theme).toBe('plain');
    expect.soft(reference.head, theme).toBe('plain');
    expect.soft(mine.clips, theme).toBe(true);
  }
});

test('an admin can void and restore courier payment from a received parcel in the daily log', { session: 'admin' }, async ({ app, browser, screen }) => {
  const { main, day, reference, parcel, unpaid, correct } = await openInspectedParcel({ app, browser, screen });
  await correct('12.50', 'Courier receipt');
  await expect(parcel).toContainText('دفعنا للمندوب: $12.50');
  await correct('0', 'Customer paid');
  await expect(parcel).toContainText(unpaid);
  await correct('7.25', 'Verified store payment');
  await expect(parcel).toContainText('دفعنا للمندوب: $7.25');
  await browser.reload();
  await expect(parcel).toContainText('دفعنا للمندوب: $7.25');
  // Restore the original zero through the other Admin entry point.
  await app.open('/expenses-vendors');
  await main.getByRole('tab', /المصاريف/).tap();
  const linked = main.getByRole('row').filter({ hasText: reference });
  await linked.getByRole('button', 'تصحيح المصروف').tap();
  const expense = screen.getByRole('dialog', 'تصحيح مصروف');
  await expense.getByLabel('المبلغ المصحح').fill('0');
  await expense.getByLabel('سبب التصحيح').fill('Restore the original answer');
  await expense.getByRole('button', 'حفظ التصحيح').tap();
  await expect(expense).toHaveCount(0);
  await expect(linked).toHaveCount(0);
  await app.open(`/daily-log?date=${day}`);
  await expect(parcel).toContainText(unpaid);
});

test('a refused parcel after its courier amount is corrected to zero', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const { main, day, reference, parcel, unpaid, correct } = await openInspectedParcel({ app, browser, screen });
  // The expense belongs to today, even though the parcel was received earlier.
  async function checkExpense(total: string) {
    await app.open('/daily-log?section=expenses');
    await expect(main.getByRole('table', 'المصاريف اليومية')).toBeVisible();
    await main.getByRole('searchbox').fill(reference);
    await expect(main.getByText(`المجموع $${total}`, { exact: true })).toBeVisible();
  }
  await correct('12.50', 'Courier receipt');
  await expect(parcel).toContainText('دفعنا للمندوب: $12.50');
  await checkExpense('12.50');
  await app.open(`/daily-log?date=${day}`);
  await expect(parcel).toContainText('دفعنا للمندوب: $12.50');
  await correct('0', 'Customer paid');
  await expect(parcel).toContainText(unpaid);
  await agent.assert(
    'The Arabic daily log clearly identifies Inspected Parcel Plate as طرد مرفوض. Its amount cell says لم ندفع شيئاً للمندوب and shows no courier charge or refund.',
    { vision: 'only', timeout: 120_000 },
  );
  await checkExpense('0');
  await expect(main.getByRole('status')).toContainText('لا توجد حركات مطابقة');

  // The tests above measure what the model cannot see, such as thin lines. It judges only whether the dialog reads well.
  await app.open(`/daily-log?date=${day}`);
  await parcel.getByRole('button').tap();
  const details = screen.getByTestId('entry-panel');
  await expect(details.getByRole('button', 'تصحيح مبلغ المندوب')).toBeVisible();
  // Muted names and heavier values are too fine for the model, so they are measured.
  const words = await browser.evaluate(() => ['dt', 'dd'].map((tag) => {
    const { color, fontWeight } = getComputedStyle(document.querySelector(`[data-testid="entry-panel"] ${tag}`)!);
    return `${color} ${fontWeight}`;
  }));
  expect(words).toEqual(['rgb(98, 72, 72) 400', 'rgb(70, 25, 31) 500']);
  await agent.assert(
    'The panel at the side, titled طرد مرفوض, reads well. Under the title stand the place and the date, then two lines that name who recorded it and what the courier got, a small table of products, and at the bottom two buttons side by side, فتح الطلب and تصحيح مبلغ المندوب. All of it is clear dark text on a light surface, and no part covers or cuts off another.',
    { vision: 'only', timeout: 120_000 },
  );
});
