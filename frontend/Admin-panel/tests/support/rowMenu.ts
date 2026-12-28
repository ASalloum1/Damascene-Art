/** Opens the ⋮ of a table's row and presses one of its entries: what can be done with a record stands there (#404). */
export async function pressInRowMenu(screen, row, entry: string) {
  await row.getByRole('button', /^(خيارات|Actions for) /).tap();
  await screen.getByRole('menuitem', entry).tap();
}
