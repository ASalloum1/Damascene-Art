import { formatNum } from './dailyWorkbenchHelpers.mjs';

const arabicPlurals = new Intl.PluralRules('ar-SY-u-nu-latn');
const arabicLabels = {
  one: 'منتج آخر',
  two: 'منتجان آخران',
  few: 'منتجات أخرى',
  many: 'منتجاً آخر',
  other: 'منتج آخر',
};

export function productSummary(names, en) {
  if (names.length < 2) return null;
  const others = new Set(names).size - 1;
  if (others < 1) return null;
  const label = en
    ? (others === 1 ? 'more product' : 'more products')
    : arabicLabels[arabicPlurals.select(others)];
  return { first: names[0], count: `+${formatNum(others)}`, label };
}
