// Arabic/English count phrases used by the approved restock and request screens (#86) and refused parcels (#302).
const WORDS = {
  item: { one: 'بند واحد', two: 'بندان', few: 'بنود', many: 'بنداً', en: ['item', 'items'] },
  product: { one: 'صنف واحد', two: 'صنفان', few: 'أصناف', many: 'صنفاً', en: ['product', 'products'] },
  request: { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلباً', en: ['request', 'requests'] },
  piece: { one: 'قطعة واحدة', two: 'قطعتان', few: 'قطع', many: 'قطعة', en: ['piece', 'pieces'] },
};

export function countWords(kind, count, lang = 'ar') {
  const n = Number(count || 0);
  const word = WORDS[kind];
  if (lang === 'en') return `${n} ${word.en[n === 1 ? 0 : 1]}`;
  if (n === 1) return word.one;
  if (n === 2) return word.two;
  return `${n} ${n >= 3 && n <= 10 ? word.few : word.many}`;
}
