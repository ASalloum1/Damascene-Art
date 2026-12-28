import { isolateMoney } from '../../../../shared/inlineValue.jsx';

/** What the page says once a return is in the books. */
export function returnDone(t, money, number, paid) {
  const amount = money(paid);
  return isolateMoney(Number(paid) > 0
    ? t(`رُدّ ${amount} للعميل وسُجّل إرجاع \u2066${number}\u2069.`, `${amount} refunded. The return of ${number} is recorded.`)
    : t(`سُجّل قرارك على \u2066${number}\u2069 دون صرف مبلغ.`, `Your decisions on ${number} are recorded without a payout.`));
}
