import Badge from './ui/Badge.jsx';
import catalog from './productCatalog.module.css';

// What needs somebody has a colour; a product that simply sells is a quiet word.
const STATES = {
  active: { ar: 'نشط', en: 'Active' },
  low: { ar: 'مخزون منخفض', en: 'Low stock', variant: 'warning' },
  empty: { ar: 'نافد المخزون', en: 'Out of stock', variant: 'danger' },
  offline: { ar: 'مخفي أونلاين', en: 'Hidden online', variant: 'default' },
  hidden: { ar: 'مخفي', en: 'Hidden', variant: 'default' },
};

export const productStateWord = (state, english) => STATES[state][english ? 'en' : 'ar'];

/** @param state from `cardState` */
export default function ProductState({ state, english }) {
  const { variant } = STATES[state];
  const word = productStateWord(state, english);
  return variant ? <Badge text={word} variant={variant} /> : <span className={catalog.plain}>{word}</span>;
}
