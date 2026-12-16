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

/** "$1,234.50" in English, "1,234.50 $" in Arabic. Empty for a missing amount. */
export function formatMoney(value, lang) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return '';
  const amount = n.toLocaleString(localeFor(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return lang === 'en' ? `$${amount}` : `${amount} $`;
}

export function formatDate(iso, lang, options = { year: 'numeric', month: 'long', day: 'numeric' }) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(localeFor(lang), options);
}

/** Order statuses by the API's normalized key (ApiPresenter::normalizeOrderStatus). */
export const ORDER_STATUS = {
  new: { ar: 'جديد', en: 'New', tone: 'warning', step: 0 },
  processing: { ar: 'قيد التجهيز', en: 'Being prepared', tone: 'neutral', step: 1 },
  shipped: { ar: 'تم الشحن', en: 'Shipped', tone: 'neutral', step: 2 },
  completed: { ar: 'تم التسليم', en: 'Delivered', tone: 'success', step: 3 },
  cancelled: { ar: 'ملغي', en: 'Cancelled', tone: 'error', step: -1 },
  returned: { ar: 'مرتجع', en: 'Returned', tone: 'error', step: -1 },
};

const RAW_STATUS = { pending: 'new', preparing: 'processing', delivered: 'completed', canceled: 'cancelled' };

/** The status entry for a normalized key or a raw cart status (orders/latest sends raw ones). */
export function orderStatus(status) {
  const key = String(status ?? '').trim().toLowerCase();
  return ORDER_STATUS[RAW_STATUS[key] ?? key] ?? ORDER_STATUS.new;
}

export const PAYMENT_METHOD = {
  credit_card: { ar: 'بطاقة ائتمان', en: 'Credit card' },
  paypal: { ar: 'PayPal', en: 'PayPal' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  cash_on_delivery: { ar: 'دفع عند التسليم', en: 'Cash on delivery' },
};

export const SHIPPING_TYPE = {
  standard: { ar: 'شحن عادي', en: 'Standard shipping' },
  express: { ar: 'شحن سريع', en: 'Express shipping' },
};
