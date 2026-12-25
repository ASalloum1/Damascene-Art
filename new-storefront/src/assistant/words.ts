// The words of the assistant.
import type { Lang } from '../lib/lang';
import type { Trouble } from './chat';

const AR = {
  open: 'المساعد الذكي، Damascene Art',
  /** The same way in, where there is room to say it. */
  ask: 'اسأل المساعد في الموقع',
  label: 'نافذة المساعد الذكي',
  title: 'المساعد الذكي',
  available: 'متاح لخدمتك على مدار الساعة',
  clear: 'مسح المحادثة',
  close: 'إغلاق',
  question: 'رسالة إلى المساعد الذكي',
  placeholder: 'اكتب سؤالك هنا…',
  offlinePlaceholder: 'أنت غير متصل بالإنترنت…',
  send: 'إرسال',
  stop: 'أوقف الرد',
  hint: 'اضغط Enter للإرسال • Shift + Enter لسطر جديد',
  typing: 'المساعد يكتب',
  notSent: 'لم تُرسل · اضغط لإعادة الإرسال',
  resendLabel: (text: string) => `إعادة إرسال الرسالة التي لم تُرسل: ${text}`,
  slow: 'يستغرق الرد وقتاً أطول من المعتاد. ما زال المساعد يعمل عليه، ويمكنك إيقافه متى شئت.',
  // The store's name follows it.
  greeting: 'أهلاً بك في',
  purpose: 'أنا هنا لمساعدتك على اختيار المنتج المناسب، والإجابة عن أسئلتك حول الطلب والدفع والعناية بالمنتجات، وشرح الحرف اليدوية الدمشقية. كيف يمكنني خدمتك؟',
  /** For somebody who would rather ask a person: the ways are in lib/contact.ts. */
  person: 'تفضّل أن تسأل شخصاً؟ راسلنا على واتساب أو اتصل بنا.',
  suggestions: [
    'اقترح لي منتجاً هادئاً لغرفة الجلوس',
    'كيف يتم الدفع والتوصيل؟',
    'كيف أعتني بالصندوق المطعّم بالصدف؟',
  ],
  state: {
    offline: 'أنت غير متصل بالإنترنت',
    down: 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً',
  },
  errors: {
    too_long: 'تعذّر إرسال الرسالة: اكتب رسالة من 1 إلى 500 حرف.',
    rate_limited: 'وصلت إلى الحد المسموح من الرسائل خلال دقيقة. انتظر قليلاً ثم أعد المحاولة.',
    server: 'تعذّر الوصول إلى المساعد. أعد المحاولة.',
    network: 'يبدو أنك غير متصل بالإنترنت. أعد المحاولة.',
    other: 'تعذّر إرسال الرسالة. أعد المحاولة.',
  },
};

const EN = {
  open: 'Smart assistant, Damascene Art',
  ask: 'Ask the assistant on this site',
  label: 'Smart assistant window',
  title: 'Smart assistant',
  available: 'Here to help, any time',
  clear: 'Clear conversation',
  close: 'Close',
  question: 'Message to the smart assistant',
  placeholder: 'Type your question…',
  offlinePlaceholder: 'You are offline…',
  send: 'Send',
  stop: 'Stop the answer',
  hint: 'Press Enter to send • Shift + Enter for a new line',
  typing: 'The assistant is typing',
  notSent: 'Not sent · Tap to resend',
  resendLabel: (text: string) => `Resend the unsent message: ${text}`,
  slow: 'This reply is taking longer than usual. The assistant is still working on it, and you can stop it at any time.',
  greeting: 'Welcome to',
  purpose: 'I can help you choose the right product, answer your questions about ordering, payment and caring for your products, and explain Damascene handcrafts. How can I help?',
  person: 'Prefer to ask a person? Message us on WhatsApp or call us.',
  suggestions: [
    'Suggest a calm product for a living room',
    'How do payment and delivery work?',
    'How do I care for a mother-of-pearl inlaid box?',
  ],
  state: {
    offline: 'You are offline',
    down: 'The service is unavailable right now. Try again later.',
  },
  errors: {
    too_long: 'This message could not be sent: write between 1 and 500 characters.',
    rate_limited: 'You have reached the message limit for this minute. Wait a moment and try again.',
    server: 'The assistant could not be reached. Try again.',
    network: 'You seem to be offline. Try again.',
    other: 'The message could not be sent. Try again.',
  },
};

export type Words = Omit<typeof AR, 'errors'> & { errors: Record<Trouble | 'other', string> };
export const wordsOf = (lang: Lang): Words => (lang === 'en' ? EN : AR);
