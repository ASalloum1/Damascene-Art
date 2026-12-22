import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { localizeCopy } from './customerApi.js';

const unavailable = { ar: 'لم يعد هذا المنتج متاحاً.', en: 'This product is no longer available.' };
export const cartCopy = {
  byCode: {
    product_unavailable: unavailable,
    sold_out: { ar: 'هذا المنتج غير متوفر حالياً.', en: 'This product is currently unavailable.' },
    insufficient_stock: {
      ar: 'الكمية المطلوبة غير متوفرة حالياً.',
      en: 'The requested quantity is unavailable.',
    },
    cart_quantity_limit: {
      ar: 'تتجاوز هذه الكمية الحد المسموح لهذا المنتج في الطلب الواحد.',
      en: 'This exceeds the per-order limit for this product.',
    },
  },
  byField: {
    count: { ar: 'اختر كمية صالحة.', en: 'Choose a valid quantity.' },
    product_id: unavailable,
  },
};

/** What to do about sold-out lines, as the cart and checkout say it. */
export function removeSoldOut(count, english) {
  if (count > 1) {
    return english
      ? 'These products are currently unavailable. Remove them from your cart to place your order.'
      : 'هذه المنتجات غير متوفرة حالياً. احذفها من السلة لتأكيد الطلب.';
  }
  return english
    ? 'This product is currently unavailable. Remove it from your cart to place your order.'
    : 'هذا المنتج غير متوفر حالياً. احذفه من السلة لتأكيد الطلب.';
}

const lineGone = { ar: 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.', en: 'This product is no longer in your cart. Refresh the page.' };
const errors = {
  load: { fallback: { ar: 'تعذّر تحميل السلة.', en: 'Could not load your cart.' } },
  quantity: {
    byField: { product_cart_id: lineGone },
    byStatus: { 404: lineGone },
    fallback: { ar: 'تعذّر تغيير الكمية.', en: 'Could not change the quantity.' },
  },
  remove: {
    byField: { id: lineGone },
    byStatus: { 404: lineGone },
    fallback: { ar: 'تعذّر إزالة المنتج من السلة.', en: 'Could not remove the product from your cart.' },
  },
  applyCoupon: {
    byField: { code: { ar: 'أدخل كود خصم صالحاً.', en: 'Enter a valid coupon code.' } },
    byStatus: { 404: { ar: 'كود الخصم غير صالح أو غير متاح لحسابك.', en: 'This coupon is invalid or unavailable for your account.' } },
    fallback: { ar: 'تعذّر تطبيق كود الخصم.', en: 'Could not apply the coupon.' },
  },
  removeCoupon: {
    byStatus: { 404: { ar: 'لم نجد سلة مفتوحة لإزالة كود الخصم منها، حدّث الصفحة.', en: 'There is no active cart to remove the coupon from. Refresh the page.' } },
    fallback: { ar: 'تعذّر إزالة كود الخصم.', en: 'Could not remove the coupon.' },
  },
};

// A visible refusal can outlive a change of language in the header.
export function cartErrorMessage(error, operation, lang) {
  const copy = localizeCopy({ ...errors[operation], byCode: cartCopy.byCode, lang });
  return apiErrorMessage(error instanceof TypeError ? { status: 0 } : error, copy);
}
