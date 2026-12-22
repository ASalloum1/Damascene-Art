import { formatMoney } from './dailyWorkbenchHelpers.mjs';

// Receipts predating the payment question have no recorded answer.
export default function CourierPayment({ amount, t }) {
  if (amount == null) return null;
  if (Number(amount) === 0) return t('لم ندفع شيئاً للمندوب', 'We paid the courier nothing');
  return <>{t('دفعنا للمندوب:', 'We paid the courier:')} <bdi dir="ltr">{formatMoney(amount)}</bdi></>;
}
