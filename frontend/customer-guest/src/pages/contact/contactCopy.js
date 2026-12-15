import { toLatinDigits } from '../../utils/locale.js';

export const CONTACT_COPY = {
  title: { ar: 'تواصل معنا', en: 'Contact us' },
  lead: {
    ar: 'راسل فريق الدعم عن طلب أو إرجاع أو أي استفسار، وتابع الردود هنا.',
    en: 'Message our Support Team about an order, a return or any question, and follow the replies here.',
  },
  // Visitor
  visitorTitle: { ar: 'سجّل الدخول لمراسلة فريق الدعم', en: 'Sign in to message our Support Team' },
  visitorBody: {
    ar: 'محادثات الدعم متاحة للزبائن المسجّلين، لتبقى مرتبطة بطلباتك وتتابع ردودها في أي وقت.',
    en: 'Support conversations are for registered customers, so they stay linked to your orders and you can follow the replies anytime.',
  },
  signIn: { ar: 'تسجيل الدخول', en: 'Sign in' },
  register: { ar: 'إنشاء حساب', en: 'Create an account' },
  assistantTitle: { ar: 'تتصفح زائراً؟', en: 'Browsing as a visitor?' },
  assistantBody: {
    ar: 'المساعد الآلي متاح للزوار في أي وقت، دون تسجيل.',
    en: 'The storefront assistant is open to visitors anytime, without an account.',
  },
  askAssistant: { ar: 'اسأل المساعد', en: 'Ask the assistant' },
  // Inbox
  conversations: { ar: 'محادثاتك', en: 'Your conversations' },
  newMessage: { ar: 'رسالة جديدة', en: 'New message' },
  noConversations: { ar: 'لا محادثات بعد', en: 'No conversations yet' },
  noConversationsBody: {
    ar: 'أول رسالة ترسلها تفتح محادثة مع فريق الدعم، وتجد ردودها هنا.',
    en: 'Your first message opens a conversation with the Support Team, and its replies arrive here.',
  },
  loadingList: { ar: 'جارٍ تحميل المحادثات', en: 'Loading conversations' },
  loadingThread: { ar: 'جارٍ تحميل الرسائل', en: 'Loading messages' },
  listError: { ar: 'تعذّر تحميل محادثات الدعم.', en: 'Unable to load your support conversations.' },
  threadError: { ar: 'تعذّر تحميل المحادثة.', en: 'Unable to load the conversation.' },
  retry: { ar: 'إعادة المحاولة', en: 'Try again' },
  open: { ar: 'مفتوحة', en: 'Open' },
  closed: { ar: 'مغلقة', en: 'Closed' },
  unread: { ar: 'غير مقروءة', en: 'unread' },
  imageMessage: { ar: 'صورة مرفقة', en: 'Image attachment' },
  you: { ar: 'أنت', en: 'You' },
  supportTeam: { ar: 'فريق الدعم', en: 'Support Team' },
  back: { ar: 'العودة إلى المحادثات', en: 'Back to conversations' },
  reopenNote: {
    ar: 'هذه المحادثة مغلقة. يعيد ردّك فتحها، أو ابدأ رسالة جديدة.',
    en: 'This conversation is closed. Your reply reopens it, or start a new message.',
  },
  replyPlaceholder: { ar: 'اكتب ردّك إلى فريق الدعم', en: 'Write your reply to the Support Team' },
  replyLabel: { ar: 'ردّك', en: 'Your reply' },
  send: { ar: 'إرسال', en: 'Send' },
  enterHint: { ar: '\u2066Enter\u2069 للإرسال، و\u2066Shift+Enter\u2069 لسطر جديد', en: 'Enter to send, Shift+Enter for a new line' },
  addPhoto: { ar: 'إرفاق صورة', en: 'Attach a photo' },
  photoFile: { ar: 'ملف الصورة', en: 'Photo file' },
  removePhoto: { ar: 'إزالة الصورة', en: 'Remove the photo' },
  imageTooLarge: { ar: 'الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.', en: 'The photo is larger than 5 MB. Choose a smaller one.' },
  imageType: { ar: 'يُقبل JPG أو PNG أو WebP فقط.', en: 'Only JPG, PNG or WebP photos are accepted.' },
  started: { ar: 'آخر نشاط', en: 'Last activity' },
  teamNote: {
    ar: 'يردّ عليك موظفو المتجر باسم «فريق الدعم».',
    en: 'Store staff reply to you as «Support Team».',
  },
  otherWays: { ar: 'طرق أخرى للتواصل', en: 'Other ways to reach us' },
  live: { ar: 'متصل لحظياً', en: 'Live' },
  connecting: { ar: 'جارٍ الاتصال', en: 'Connecting' },
};

export const t = (entry, english) => (english ? entry.en : entry.ar);

const LINKED_LABELS = {
  order: ['طلب', 'Order'],
  return_request: ['طلب إرجاع', 'Return'],
  special_order: ['طلب مخصص', 'Custom order'],
  product_review: ['تقييمك للمنتج', 'Your review of'],
};

export function linkedPrefix(record, english) {
  // A store rating has no reference the customer would recognise.
  if (record.type === 'store_rating') return english ? 'Your rating of our service' : 'تقييمك لخدمة المتجر';
  // A custom order and a wholesale request share `special_order`; `order_type` tells them apart.
  const labels = record.type === 'special_order' && record.order_type === 'wholesale'
    ? ['طلب جملة', 'Wholesale request']
    : LINKED_LABELS[record.type] ?? LINKED_LABELS.special_order;
  return labels[english ? 1 : 0];
}

// The native select accepts plain text only. Its record codes always read LTR.
export function linkedLabel(record, english) {
  const label = record.type === 'return_request' && !english ? 'إرجاع' : linkedPrefix(record, english);
  return `${label} \u2066${toLatinDigits(record.reference)}\u2069`;
}

export const CONTACT_FACTS = [
  { icon: 'mail', value: { ar: 'info@damascene-art.com', en: 'info@damascene-art.com' }, ltr: true },
  { icon: 'phone', value: { ar: '+963 11 000 0000', en: '+963 11 000 0000' }, ltr: true },
  { icon: 'whatsapp', value: { ar: 'واتساب: \u2066+963 900 000 000\u2069', en: 'WhatsApp: +963 900 000 000' } },
  { icon: 'place', value: { ar: 'دمشق، سوق الحميدية', en: 'Damascus, Al-Hamidiyah Souq' } },
  { icon: 'hours', value: { ar: 'من السبت إلى الخميس، 9 ص إلى 6 م', en: 'Saturday to Thursday, 9 AM to 6 PM' } },
];

export function previewText(conversation, english) {
  return conversation.last_message?.body
    || (conversation.last_message?.attachments?.length ? t(CONTACT_COPY.imageMessage, english) : '');
}
