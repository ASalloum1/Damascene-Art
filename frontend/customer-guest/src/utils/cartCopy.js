const unavailable = { ar: 'لم يعد هذا المنتج متاحاً.', en: 'This product is no longer available.' };
export const cartCopy = {
  byCode: {
    product_unavailable: unavailable,
    sold_out: { ar: 'نفدت كمية هذا المنتج.', en: 'This product is sold out.' },
    insufficient_stock: {
      ar: 'الكمية المطلوبة غير متوفرة حالياً، خفّض الكمية أو',
      en: 'The requested quantity is unavailable. Reduce it or',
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
