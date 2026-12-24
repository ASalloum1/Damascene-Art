/** $65, $1,310, $1,310.50 in both languages. */
export const money = (amount: number) => {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `${amount < 0 ? '−' : ''}$${Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
};

export const Money = ({ amount }: { amount: number }) => <bdi dir="ltr" className="money">{money(amount)}</bdi>;
