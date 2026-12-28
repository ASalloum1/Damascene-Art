/** $65, $1,310, $1,310.50 in both languages (#179). It is rounded to the cent before it is called whole, so a sum of 999.999 is $1,000 too. */
export const money = (amount: number) => {
  const digits = Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
  return `${amount < 0 && digits !== '0' ? '−' : ''}$${digits}`;
};

export const Money = ({ amount }: { amount: number }) => <bdi dir="ltr" className="money">{money(amount)}</bdi>;
