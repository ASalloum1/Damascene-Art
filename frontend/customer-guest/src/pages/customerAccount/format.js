// Language, appearance and number formatting shared by the #250 prototype variants.
// Digits are always 0-9 (owner rule); Arabic uses ContactPage's locale with Latin digits.
import { AR_LOCALE } from '../../utils/locale.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';

/** { lang: 'ar' | 'en', english, theme, dir } from the customer's saved preferences. */
export function useAccountLanguage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  return { lang: english ? 'en' : 'ar', english, theme: preferences.theme, dir: english ? 'ltr' : 'rtl' };
}

export const localeFor = (lang) => (lang === 'en' ? 'en-US' : AR_LOCALE);

export function formatNumber(value, lang) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString(localeFor(lang)) : '';
}

export { formatMoney } from '../../utils/currency.js';

export function formatDate(iso, lang, options = { year: 'numeric', month: 'long', day: 'numeric' }) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(localeFor(lang), options);
}

export { ORDER_STATUS, orderStatus } from './orderStatus.js';

export const PAYMENT_METHOD = {
  credit_card: { ar: 'بطاقة ائتمان', en: 'Credit card' },
  paypal: { ar: 'PayPal', en: 'PayPal' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  cash_on_delivery: { ar: 'الدفع عند الاستلام', en: 'Cash on delivery' },
};
