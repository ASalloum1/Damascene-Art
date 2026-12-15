// The storefront's Arabic locale for every Intl and toLocale* call. `-u-nu-latn`
// selects Western digits 0-9 (ADR 0037): a bare `ar-*` tag's default numbering
// system is locale dependent and is Eastern Arabic (arab) in several engines. MDN, Intl.NumberFormat()
// constructor, `numberingSystem` option: "can also be set through the nu Unicode
// extension key". The Egyptian region keeps the month names the storefront already showed.
export const AR_LOCALE = 'ar-EG-u-nu-latn';

export { toLatinDigits } from '../../../shared/toLatinDigits.mjs';
