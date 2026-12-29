import type { Lang } from '../lib/lang';
import type { Stage } from '../orders/orderFacts';
import type { OrderStatus } from '../orders/words';
import type { RequestStatus } from '../requests/sentRequests';

type Key = Stage['key'];
/** A stage: its name while the order is there, its names ahead (if another) and behind, what it means now, what it will mean, and what comes
 * next, where that is not simply the stage that follows. */
type Said = { name: string; ahead?: string; done: string; now: string; later: string; next?: string };
type Copy = {
  title: string;
  stage: Record<Key, Said>;
  request: Record<Key, Said>;
  over: Partial<Record<OrderStatus | RequestStatus, { name: string; line: string }>>;
};

export const WORDS: Record<Lang, Copy> = {
  ar: {
    title: 'طلباتي',
    stage: {
      new: { name: 'وصلنا طلبك', done: 'وصلنا طلبك', now: 'حجزنا لك منتجاتك، وتجهيزها هو الخطوة التالية.', later: '' },
      processing: { name: 'نجهّزه لك', done: 'جهّزناه لك', now: 'نحضّر منتجاتك للشحن.', later: 'بعد استلام الطلب نحضّر منتجاتك للشحن.' },
      shipped: { name: 'في الطريق إليك', done: 'شحنّاه إليك', now: 'خرج طلبك من المتجر.', later: 'حين تجهز المنتجات، تخرج من المتجر إليك.' },
      completed: { name: 'وصلك طلبك', ahead: 'يصلك طلبك', done: 'وصلك طلبك', now: 'سلّمناك الطلب.', later: 'في النهاية نسلّمك الطلب.' },
    },
    request: {
      new: { name: 'وصلنا طلبك', done: 'وصلنا طلبك', now: 'يتواصل معك الفريق للاتفاق على التفاصيل والسعر.', later: '', next: 'نراجعه ونرسل لك السعر' },
      processing: { name: 'نعمل عليه', done: 'جهّزناه لك', now: 'قبل المتجر طلبك وبدأ العمل عليه.', later: 'إن قبل المتجر طلبك، يبدأ العمل عليه.' },
      shipped: { name: 'في الطريق إليك', done: 'شحنّاه إليك', now: 'خرج طلبك من المتجر.', later: 'حين يجهز، يخرج من المتجر إليك.' },
      completed: { name: 'وصلك طلبك', ahead: 'يصلك طلبك', done: 'وصلك طلبك', now: 'سلّمناك الطلب.', later: 'في النهاية نسلّمك الطلب.' },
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
      shipped: { name: 'On its way to you', done: 'We shipped it', now: 'Your order has left the shop.', later: 'When the products are ready, they leave the shop for you.' },
      completed: { name: 'Your order arrived', ahead: 'Your order arrives', done: 'Your order arrived', now: 'We have delivered your order.', later: 'At the end we deliver your order.' },
    },
    request: {
      new: { name: 'We have your request', done: 'We received your request', now: 'The team contacts you to agree on the details and the price.', later: '', next: 'We read it and send you the price' },
      processing: { name: 'We are working on it', done: 'We got it ready', now: 'The store accepted your request and started the work.', later: 'If the store accepts your request, the work starts.' },
      shipped: { name: 'On its way to you', done: 'We shipped it', now: 'Your order has left the shop.', later: 'When it is ready, it leaves the shop for you.' },
      completed: { name: 'Your order arrived', ahead: 'Your order arrives', done: 'Your order arrived', now: 'We have delivered it.', later: 'At the end we deliver it.' },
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
/** What comes after the stage where the order is now. Null once it has arrived. */
export const nextOf = (stages: Stage[], words: Copy['stage']) => { const now = nowOf(stages)!, next = stages[stages.indexOf(now) + 1]; return next ? words[now.key].next ?? words[next.key].ahead ?? words[next.key].name : null; };
