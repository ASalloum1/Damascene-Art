// How a test finds its way on the admin's page of custom, wholesale and restoration requests (#404).

/** What holds one request's button: `place` is a column, the board or the log. By number, because «#1» also stands in «#12». */
const holding = (browser, parts, id) => parts.filter({ has: browser.locator(`[data-request="${id}"]`) });

export const requestCard = (browser, place, id) => holding(browser, place.getByRole('article'), id);

/** The rows of one request in the log: one for each thing that happened to it in the period. */
export const requestRows = (browser, main, id) => holding(browser, main.getByRole('region', /^(السجلّ|Log)$/).getByRole('row'), id);

/** The request that is open beside the board or the log. */
export const requestPanel = (screen) => screen.getByTestId('request-panel');

/** The window that asks for a price, an amount or a reason. */
export const requestDialog = (screen) => screen.getByTestId('request-dialog');

/** Opens the request of a card or a row, and gives its panel. */
export async function openRequest(screen, part) {
  await part.getByRole('button').first().tap({ timeout: 15_000 });
  return requestPanel(screen);
}

export const closeRequest = (screen) => requestPanel(screen).getByRole('button', /^(إغلاق|Close)$/).tap();
