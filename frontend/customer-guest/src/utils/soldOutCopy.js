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
        remove: 'لإتمام طلبك، يُرجى إزالة هذا المنتج من السلة.',
        order: 'يمكنك [طلبه على حدة] لنصنعه خصيصاً لك، ويستغرق ذلك وقتاً أطول لأنه يُصنع عند الطلب.',
      },
      several: {
        remove: 'لإتمام طلبك، يُرجى إزالة هذه المنتجات من السلة.',
        order: 'يمكنك [طلبها على حدة] لنصنعها خصيصاً لك، ويستغرق ذلك وقتاً أطول لأنها تُصنع عند الطلب.',
      },
      together: 'وإذا رغبت في وصول جميع منتجاتك معاً في موعد واحد، يمكنك [التواصل معنا].',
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
        remove: 'Please remove this product from your cart to complete your order.',
        order: 'You can [order it separately] so we can make it especially for you, though this takes longer since it is made to order.',
      },
      several: {
        remove: 'Please remove these products from your cart to complete your order.',
        order: 'You can [order them separately] so we can make them especially for you, though this takes longer since they are made to order.',
      },
      together: 'If you would like all your products to arrive together at one time, you can [contact us].',
    },
  },
};
