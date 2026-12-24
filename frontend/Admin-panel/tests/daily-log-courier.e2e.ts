import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { choosePreference } from './support/account.ts';

// The buttons band and gold line of the open dialog named `name` (ADR 0049). browser.evaluate
// sends this function as source text, so it must stay self-contained.
function dialogLook(name: string) {
  const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"]')].find((element) =>
    element.checkVisibility()
    && document.getElementById(element.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() === name)!;
  const footer = dialog.querySelector(':scope > footer, :scope > [data-staff-dialog-footer]');
  const header = dialog.querySelector(':scope > [data-staff-dialog-header]')!;
  const box = getComputedStyle(dialog);
  const band = footer && getComputedStyle(footer);
  return {
    surface: box.backgroundColor,
    footer: band && { background: band.backgroundColor, border: `${band.borderTopWidth} ${band.borderTopStyle}` },
    line: {
      top: `${box.borderTopWidth} ${box.borderTopStyle} ${box.borderTopColor}`,
      sides: [box.borderLeftWidth, box.borderRightWidth, box.borderBottomWidth],
      corners: { rounded: parseFloat(box.borderTopLeftRadius) > 0, clips: box.overflowY !== 'visible' },
      // Chrome reports a cascaded border on a pseudo-element without a box, so count only a drawn one.
      headerTrim: (({ content, borderTopWidth }) => (content === 'none' || borderTopWidth === '0px' ? 'none' : borderTopWidth))(
        getComputedStyle(header, '::before'),
      ),
    },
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
  await date.fill(day);
  const parcel = main.getByRole('row').filter({ hasText: 'Inspected Parcel Plate' });
  const unpaid = 'لم ندفع شيئاً للمندوب';
  await expect(parcel).toContainText(unpaid);

  async function correct(amount: string, reason: string) {
    await parcel.getByRole('button').tap();
    const action = 'تصحيح مبلغ المندوب';
    await screen.getByRole('dialog', 'تفاصيل الحركة').getByRole('button', action).tap();
    const dialog = screen.getByRole('dialog', action);
    await dialog.getByLabel('المبلغ المصحح').fill(amount);
    await dialog.getByLabel('سبب التصحيح').fill(reason);
    await dialog.getByRole('button', 'حفظ التصحيح').tap();
    await expect(dialog).toHaveCount(0);
  }

  return { main, day, reference, parcel, unpaid, correct };
}

// The refused-parcel details dialog against the correction dialog it opens (the shared Modal),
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
      const details = screen.getByRole('dialog', 'تفاصيل الحركة');
      const action = details.getByRole('button', 'تصحيح مبلغ المندوب');
      await expect(action).toBeVisible();
      const mine = await browser.evaluate(dialogLook, 'تفاصيل الحركة');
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

test('the refused-parcel details footer is the cream buttons band of the correction dialog', { session: 'admin' }, async ({ app, browser, screen }) => {
  for (const { theme, mine, reference } of await compareWithCorrection({ app, browser, screen })) {
    // The line colour differs by design: the shared popup band draws --staff-popup-line, the Modal a gold gradient.
    expect.soft(mine.footer, theme).toEqual(reference.footer);
    expect.soft(mine.footer?.background, `${theme}: the band stands apart from the details`).not.toBe(mine.surface);
  }
});

test('the details dialog has one gold line that follows its corners, like the correction dialog', { session: 'admin' }, async ({ app, browser, screen }) => {
  for (const { theme, mine, reference } of await compareWithCorrection({ app, browser, screen })) {
    expect.soft(reference.line.top, theme).toMatch(/^2px solid /);
    expect.soft(mine.line.top, theme).toBe(reference.line.top);
    expect.soft(mine.line.sides, theme).toEqual(reference.line.sides);
    expect.soft(mine.line.headerTrim, theme).toBe('none');
    expect.soft(mine.line.corners, theme).toEqual({ rounded: true, clips: true });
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

test('a zero correction shows an unpaid parcel and removes its cost from daily expenses', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const { main, day, reference, parcel, unpaid, correct } = await openInspectedParcel({ app, browser, screen });
  // The expense belongs to today, even though the parcel was received earlier.
  async function checkExpense(total: string) {
    await app.open('/daily-log?section=expenses');
    await expect(main.getByRole('heading', 'المصاريف اليومية')).toBeVisible();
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
  await expect(main.getByRole('status')).toContainText('لا توجد حركات مطابقة للبحث');

  // The tests above measure the gold line on top and the cream buttons band of this dialog (#348, owner
  // 2026-12-22): the model called a white band cream. It judges only whether the dialog reads well.
  await app.open(`/daily-log?date=${day}`);
  await parcel.getByRole('button').tap();
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  await expect(details.getByRole('button', 'تصحيح مبلغ المندوب')).toBeVisible();
  await agent.assert(
    'The open تفاصيل الحركة dialog is easy to scan: a dark navy title bar with light words, then a list where each grey label on the right has its value on the left in darker bold words, and one gold button تصحيح مبلغ المندوب at the bottom. Every value is clear dark text on white, and no part covers or cuts off another.',
    { vision: 'only', timeout: 120_000 },
  );
});
