import type { Lang } from '../lib/lang';
import type { Stage } from '../orders/orderFacts';
import type { OrderStatus } from '../orders/words';
import type { RequestStatus } from '../requests/sentRequests';

type Key = Stage['key'];
type Copy = {
  title: string;
  /** A stage of an order: its name now and ahead, its name once it is behind, what it means now, and what it will mean. */
  stage: Record<Key, { name: string; done: string; now: string; later: string }>;
  request: Record<Key, { name: string; done: string; now: string; later: string }>;
  over: Partial<Record<OrderStatus | RequestStatus, { name: string; line: string }>>;
};

export const WORDS: Record<Lang, Copy> = {
  ar: {
    title: 'طلباتي',
    stage: {
      new: { name: 'وصلنا طلبك', done: 'وصلنا طلبك', now: 'حجزنا لك منتجاتك، وتجهيزها هو الخطوة التالية.', later: '' },
      processing: { name: 'نجهّزه لك', done: 'جهّزناه لك', now: 'نحضّر منتجاتك للشحن.', later: 'بعد استلام الطلب نحضّر منتجاتك للشحن.' },
      shipped: { name: 'في الطريق إليك', done: 'خرج إليك', now: 'خرج طلبك من المتجر.', later: 'حين تجهز المنتجات، تخرج من المتجر إليك.' },
      completed: { name: 'بين يديك', done: 'بين يديك', now: 'سلّمناك الطلب.', later: 'هنا ينتهي الطريق: نسلّمك الطلب.' },
    },
    request: {
      new: { name: 'وصلنا طلبك', done: 'وصلنا طلبك', now: 'يتواصل معك الفريق للاتفاق على التفاصيل والسعر.', later: '' },
      processing: { name: 'نعمل عليه', done: 'صنعناه لك', now: 'قبل المتجر طلبك وبدأ العمل عليه.', later: 'إن قبل المتجر طلبك، يبدأ العمل عليه.' },
      shipped: { name: 'في الطريق إليك', done: 'خرج إليك', now: 'خرج طلبك من المتجر.', later: 'حين يجهز، يخرج من المتجر إليك.' },
      completed: { name: 'بين يديك', done: 'بين يديك', now: 'سلّمناك الطلب.', later: 'هنا ينتهي الطريق: نسلّمك الطلب.' },
    },
    over: {
      cancelled: { name: 'أُلغي هذا الطلب', line: 'لن تتقدم حالته بعد الآن.' },
      returned: { name: 'عاد إلينا هذا الطلب', line: 'استلم الفرع كل ما أرجعته.' },
      refused: { name: 'لم يُستلم هذا الطلب', line: 'رُفض عند التوصيل، ولن تتقدم حالته بعد الآن.' },
      rejected: { name: 'لم نستطع قبول هذا الطلب', line: 'اكتب لنا إن كان عندك سؤال.' },
      closed: { name: 'أُغلق هذا الطلب', line: 'يسعدنا تواصلك معنا لأي استفسار.' },
    },
  },
  en: {
    title: 'My orders',
    stage: {
      new: { name: 'We have your order', done: 'We received your order', now: 'Your products are kept for you. Preparing them comes next.', later: '' },
      processing: { name: 'We are preparing it', done: 'We prepared it', now: 'Your products are being made ready to ship.', later: 'After we receive the order, we make your products ready to ship.' },
      shipped: { name: 'On its way to you', done: 'It left the shop', now: 'Your order has left the shop.', later: 'When the products are ready, they leave the shop for you.' },
      completed: { name: 'In your hands', done: 'In your hands', now: 'We have delivered your order.', later: 'The road ends here: we deliver your order.' },
    },
    request: {
      new: { name: 'We have your request', done: 'We received your request', now: 'The team contacts you to agree on the details and the price.', later: '' },
      processing: { name: 'We are working on it', done: 'We made it', now: 'The store accepted your request and started the work.', later: 'If the store accepts your request, the work starts.' },
      shipped: { name: 'On its way to you', done: 'It left the shop', now: 'Your order has left the shop.', later: 'When it is ready, it leaves the shop for you.' },
      completed: { name: 'In your hands', done: 'In your hands', now: 'We have delivered it.', later: 'The road ends here: we deliver it.' },
    },
    over: {
      cancelled: { name: 'This order was cancelled', line: 'Its status will not change any further.' },
      returned: { name: 'This order came back', line: 'A branch accepted everything you brought back.' },
      refused: { name: 'This order was not accepted', line: 'It was refused at the door. Its status will not change any further.' },
      rejected: { name: 'We could not accept this one', line: 'Write to us if you have a question.' },
      closed: { name: 'This request was closed', line: 'We are happy to help with any questions.' },
    },
  },
};

/** How much of the picture has its colour: a quarter for each stage that is reached. */
export const shareOf = (stages: Stage[]) => { const here = stages.findIndex((one) => one.here); return stages.length ? (here < 0 ? 1 : (here + 1) / stages.length) : 0; };
export const nowOf = (stages: Stage[]) => stages.find((one) => one.here) ?? stages.at(-1);
