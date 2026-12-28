// What the list of stores and the panel of one branch say in the same way (#404).
/* eslint-disable react-refresh/only-export-components -- one small component beside the name of its switch */
import { moneyOf } from '../../../../../shared/reports/overviewModel.mjs';
import s from './Branches.module.css';

/** The month's net sales of a branch, or why there is none to show. */
export function MonthSales({ row, tx }) {
  if (row.sold === null) return <span className={s.none}>—</span>;
  return row.sold ? <bdi dir="ltr">{moneyOf(row.month.net_amount)}</bdi> : <span className={s.none}>{tx('لا مبيعات بعد', 'No sales yet')}</span>;
}

export const onlineSwitchName = (store, english) => (english ? `Sell the products of ${store.name} online` : `بيع منتجات ${store.name} أونلاين`);
