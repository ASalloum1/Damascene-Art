/**
 * The words for products that are «غير متوفر حالياً» (GLOSSARY, #375). `refused` is what a customer
 * can do when checkout refuses one of them, or several; the words in brackets are the link.
 */
export const soldOutCopy = {
  ar: {
    badge: 'غير متوفر',
    now: 'غير متوفر حالياً',
    section: 'منتجات غير متوفرة حالياً',
    sectionNote: 'يمكنك اختيار أحد هذه المنتجات لنصنعه خصيصاً لك.',
    noneTitle: 'لا توجد منتجات غير متوفرة',
    noneHint: 'كل منتجات المتجر متوفرة الآن',
    offer: 'هذا المنتج غير متوفر حالياً، ولكن يمكننا صنعه خصيصاً لك. يستغرق ذلك وقتاً أطول، وقد تصل المدة إلى شهر.',
    request: 'اطلبه لنصنعه من أجلك',
    refused: {
      one: {
        remove: 'لإتمام طلبك، أزله من السلة.',
        order: '[اطلبه على حدة] لنصنعه لك، وقد يستغرق ذلك شهراً.',
      },
      several: {
        remove: 'لإتمام طلبك، أزلها من السلة.',
        order: '[اطلبها على حدة] لنصنعها لك، وقد يستغرق ذلك شهراً.',
      },
      together: 'تريد منتجاتك كلها معاً؟ [تواصل معنا].',
    },
  },
  en: {
    badge: 'Out of stock',
    now: 'Currently unavailable',
    section: 'Products currently unavailable',
    sectionNote: 'Choose any product here to request one made especially for you.',
    noneTitle: 'No unavailable products',
    noneHint: 'Every product in the shop is available now.',
    offer: 'This product is currently unavailable, but we can make one especially for you. Crafting it takes longer and can take up to a month.',
    request: 'Order it, made just for you',
    refused: {
      one: {
        remove: 'Remove it from your cart to complete your order.',
        order: "[Order it separately] and we'll make it for you. This can take up to a month.",
      },
      several: {
        remove: 'Remove them from your cart to complete your order.',
        order: "[Order them separately] and we'll make them for you. This can take up to a month.",
      },
      together: 'Want everything together? [Contact us].',
    },
  },
};
