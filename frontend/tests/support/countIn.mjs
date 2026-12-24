// The number in a counted noun of the staff screens (countWords): «قطعة واحدة» is 1, «قطعتان» 2,
// «3 قطع» 3, "5 pieces" 5. The Arabic one and two carry no digit.
export function countIn(text) {
  const digits = /[\d,]+/.exec(text);
  if (digits) return Number(digits[0].replaceAll(',', ''));
  if (/واحدة?(?!\p{L})/u.test(text)) return 1;
  if (/(ان|ين)(?!\p{L})/u.test(text)) return 2;
  throw new Error(`No count in "${text}"`);
}
