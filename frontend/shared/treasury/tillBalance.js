import { formatMoney } from '../dailyWorkbenchHelpers.mjs';

export const calculatedBalance = (site) => site?.treasury?.calculated_balance;
/** The calculated balance as money, or a dash while the server did not send one: it is not $0. */
export const balanceText = (site, lang) => (calculatedBalance(site) == null ? '—' : formatMoney(calculatedBalance(site), lang));
