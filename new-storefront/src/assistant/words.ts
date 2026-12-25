// The words of the assistant, as the current app has them.
import type { Lang } from '../lib/lang';
import type { Trouble } from './chat';

const AR = {
  dialogLabel: 'نافذة المساعد الذكي',
  title: 'المساعد الذكي',
  subtitle: 'متاح لخدمتك على مدار الساعة',
  clear: 'مسح المحادثة',
  close: 'إغلاق',
  inputLabel: 'رسالة إلى المساعد الذكي',
  placeholder: 'اكتب سؤالك هنا…',
  offlinePlaceholder: 'أنت غير متصل بالإنترنت…',
  send: 'إرسال',
  stop: 'إيقاف التوليد',
  hint: 'اضغط Enter للإرسال • Shift + Enter لسطر جديد',
  typing: 'المساعد يكتب',
  retry: 'إعادة المحاولة',
  notSent: 'لم تُرسل · اضغط لإعادة الإرسال',
  resendLabel: (text: string) => `إعادة إرسال الرسالة التي لم تُرسل: ${text}`,
  slow: 'يستغرق الرد وقتاً أطول من المعتاد. ما زال المساعد يعمل عليه، ويمكنك إيقافه متى شئت.',
  dismiss: 'إغلاق الإشعار',
  // The store's name follows it.
  emptyGreeting: 'أهلاً بك في',
  emptyBody: 'أنا هنا لمساعدتك على اختيار المنتج المناسب، والإجابة عن أسئلتك حول الطلب والدفع والعناية بالمنتجات، وشرح الحرف اليدوية الدمشقية. كيف يمكنني خدمتك؟',
  suggestions: [
    'اقترح لي منتجاً هادئاً لغرفة الجلوس',
    'كيف يتم الدفع والتوصيل؟',
    'كيف أعتني بالصندوق المطعّم بالصدف؟',
  ],
  banners: {
    offline: 'أنت غير متصل بالإنترنت',
    service_down: 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً',
  },
  errors: {
    too_long: 'تعذّر إرسال الرسالة: اكتب رسالة من 1 إلى 500 حرف.',
    rate_limited: 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم أعد المحاولة.',
    server: 'تعذّر الوصول إلى المساعد. أعد المحاولة.',
    network: 'يبدو أنك غير متصل بالإنترنت. أعد المحاولة.',
  },
  fallbackError: 'تعذّر إرسال الرسالة',
};

const EN = {
  dialogLabel: 'Smart assistant window',
  title: 'Smart assistant',
  subtitle: 'Here to help, any time',
  clear: 'Clear conversation',
  close: 'Close',
  inputLabel: 'Message to the smart assistant',
  placeholder: 'Type your question…',
  offlinePlaceholder: 'You are offline…',
  send: 'Send',
  stop: 'Stop generating',
  hint: 'Press Enter to send • Shift + Enter for a new line',
  typing: 'The assistant is typing',
  retry: 'Try again',
  notSent: 'Not sent · Tap to resend',
  resendLabel: (text: string) => `Resend the unsent message: ${text}`,
  slow: 'This reply is taking longer than usual. The assistant is still working on it, and you can stop it at any time.',
  dismiss: 'Close',
  emptyGreeting: 'Welcome to',
  emptyBody: 'I can help you choose the right product, answer your questions about ordering, payment and caring for your products, and explain Damascene handcrafts. How can I help?',
  suggestions: [
    'Suggest a calm product for a living room',
    'How do payment and delivery work?',
    'How do I care for a mother-of-pearl inlaid box?',
  ],
  banners: {
    offline: 'You are offline',
    service_down: 'The service is unavailable right now. Try again later.',
  },
  errors: {
    too_long: 'This message could not be sent: write between 1 and 500 characters.',
    rate_limited: 'You have reached the message limit for this minute. Wait a moment and try again.',
    server: 'The assistant could not be reached. Try again.',
    network: 'You seem to be offline. Try again.',
  },
  fallbackError: 'The message could not be sent',
};

export type Words = Omit<typeof AR, 'errors'> & { errors: Record<Trouble, string> };
export const wordsOf = (lang: Lang): Words => (lang === 'en' ? EN : AR);
