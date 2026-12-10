// PROTOTYPE ONLY: stand-in data for the #96 review prototypes, shaped on the planned
// API contract (see the handoff). Names, texts and dates are invented. The
// implementation session deletes this file and wires the real endpoints.

// GET /api/customers/products/{product}/reviews → reviews (visible only, newest first)
export const PROTOTYPE_PRODUCT_REVIEWS = [
  {
    author: 'سلمى ح.',
    rating: 5,
    text: 'وصلت مغلّفة بعناية، والنقش أدق مما توقعت. صارت المرآة الأبرز في صالوننا.',
    submitted_at: '2026-12-02T10:15:00Z',
    reply: null,
  },
  {
    author: 'Daniel K.',
    rating: 5,
    text: 'The detail is even finer in person, and it was packed with real care.',
    submitted_at: '2026-11-28T18:40:00Z',
    reply: null,
  },
  {
    author: 'محمود ر.',
    rating: 1,
    text: 'وصل المنتج وعلى حافته خدش واضح، وتأخر الشحن أسبوعاً كاملاً عن الموعد.',
    submitted_at: '2026-11-20T08:05:00Z',
    reply: {
      text: 'نعتذر منك يا محمود. تواصلنا معك واستبدلنا المنتج من فرع الشعلان، ونراجع تغليف الشحنات مع فريق المستودع حتى لا يتكرر ذلك.',
      replied_at: '2026-11-21T09:30:00Z',
    },
  },
  {
    author: 'ليلى م.',
    rating: 4,
    text: 'جميلة جداً، لكن لونها أغمق قليلاً مما ظهر في الصورة.',
    submitted_at: '2026-11-15T13:20:00Z',
    reply: {
      text: 'شكراً يا ليلى. يتغيّر لون النحاس المطروق مع الإضاءة، فأضفنا إلى صفحة المنتج صورة في ضوء النهار.',
      replied_at: '2026-11-16T11:00:00Z',
    },
  },
  {
    author: 'Omar S.',
    rating: 5,
    text: 'A gift for my mother. She has not stopped showing it to guests.',
    submitted_at: '2026-11-02T16:45:00Z',
    reply: null,
  },
  {
    author: 'هند ك.',
    rating: 5,
    text: '',
    submitted_at: '2026-10-30T12:00:00Z',
    reply: null,
  },
  {
    author: 'Yara T.',
    rating: 5,
    text: 'My second purchase from the store, and the same quality as the first.',
    submitted_at: '2026-10-12T19:10:00Z',
    reply: null,
  },
];

export function summarize(reviews) {
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let total = 0;
  for (const review of reviews) {
    distribution[review.rating] += 1;
    total += review.rating;
  }
  return {
    average: reviews.length ? Math.round((total / reviews.length) * 10) / 10 : 0,
    count: reviews.length,
    distribution,
  };
}

// GET /api/customers/products/{product}/reviews/mine → review (the signed-in customer's own)
export const PROTOTYPE_MY_PRODUCT_REVIEW = {
  rating: 4,
  text: 'النقش رائع والتغليف ممتاز. كنت أتمنى لو وصلت قبل الموعد بيومين.',
  submitted_at: '2026-12-08T17:30:00Z',
  reply: null,
};

export const PROTOTYPE_MY_REVIEW_REPLY = {
  text: 'شكراً لك! نعمل مع شركة الشحن على تقصير مدة التوصيل إلى المحافظات.',
  replied_at: '2026-12-09T08:45:00Z',
};

// GET /api/customers/reviews/mine
export const PROTOTYPE_MY_REVIEWS = {
  product_reviews: [
    {
      product: { id: 3, name: 'Copper Tray', image: '/storage/copper-tray.jpg' },
      rating: 4,
      text: 'النقش رائع والتغليف ممتاز. كنت أتمنى لو وصلت قبل الموعد بيومين.',
      status: 'published',
      hidden_reason: null,
      submitted_at: '2026-12-08T17:30:00Z',
      reply: PROTOTYPE_MY_REVIEW_REPLY,
    },
    {
      product: { id: 4, name: 'Damascus Lantern', image: '/storage/damascus-lantern.jpg' },
      rating: 5,
      text: 'الضوء الذي ينثره على الجدران ساحر في المساء.',
      status: 'pending',
      hidden_reason: null,
      submitted_at: '2026-12-09T21:05:00Z',
      reply: null,
    },
    {
      product: { id: 1, name: 'Mosaic Mirror', image: '/storage/mosaic-mirror.jpg' },
      rating: 2,
      text: 'المرآة جميلة لكن التركيب صعب. اتصلوا بي على رقمي لأشرح المشكلة.',
      status: 'hidden',
      hidden_reason: 'personal_data',
      submitted_at: '2026-11-25T10:00:00Z',
      reply: null,
    },
  ],
  store_reviews: [
    {
      order: { id: 1, order_number: 'ORD-20261201-0001' },
      rating: 5,
      text: 'تواصل سريع وتغليف يليق بالمنتجات.',
      status: 'published',
      hidden_reason: null,
      submitted_at: '2026-12-04T09:00:00Z',
      reply: {
        text: 'سعدنا بثقتك يا رامة، بانتظار زيارتك القادمة.',
        replied_at: '2026-12-04T15:20:00Z',
      },
    },
    {
      order: { id: 2, order_number: 'ORD-20261118-0007' },
      rating: 3,
      text: '',
      status: 'pending',
      hidden_reason: null,
      submitted_at: '2026-12-09T12:40:00Z',
      reply: null,
    },
  ],
};
