// How a test finds its way on the coupons page of the two staff apps (#404).

export const couponRow = (main, code) => main.getByRole('row').filter({ hasText: code });

/** «تعديل», «نسخ الرمز» or «حذف», in the menu at the end of the coupon's row. */
export async function couponAction(screen, row, name) {
  await row.getByRole('button', /^(إجراءات|Actions for) /).tap();
  await screen.getByRole('menuitem', name).tap();
}

/** Makes the coupon of the open form a VIP coupon of one customer. */
export async function chooseCouponCustomer(screen, dialog, name) {
  await dialog.getByRole('combobox', /^العميل/).tap();
  await screen.getByRole('listbox').getByRole('option', new RegExp(`^${name}`)).tap();
}
