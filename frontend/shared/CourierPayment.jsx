import { formatMoney } from './dailyWorkbenchHelpers.mjs';

// Receipts predating the payment question have no recorded answer.
export default function CourierPayment({ amount, en }) {
  if (amount == null) return null;
  if (Number(amount) === 0) return en ? 'We paid the courier nothing' : 'لم ندفع شيئاً للمندوب';
  return <>{en ? 'We paid the courier:' : 'دفعنا للمندوب:'} <bdi dir="ltr">{formatMoney(amount)}</bdi></>;
}
