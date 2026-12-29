// The words of the assistant.
import type { Lang } from '../lib/lang';
import type { Trouble } from './chat';

const AR = {
  open: 'المساعد الذكي، Damascene Art',
  /** The same way in, where there is room to say it. */
  ask: 'اسأل المساعد في الموقع',
  askAbout: 'اسأل المساعد عن هذا المنتج',
  about: (product: string) => `عندي سؤال عن «${product}»: `,
  /** Heard before each message, where the two sides cannot be seen. */
  mine: 'سؤالك:',
  its: 'المساعد:',
  label: 'نافذة المساعد الذكي',
  title: 'المساعد الذكي',
  clear: 'مسح المحادثة',
  close: 'إغلاق',
  question: 'اكتب سؤالك',
  send: 'إرسال',
  stop: 'أوقف الرد',
  typing: 'المساعد يكتب',
  notSent: 'لم يصل سؤالك. أرسله مرة ثانية',
  resendLabel: (text: string) => `لم يصل سؤالك. أرسله مرة ثانية: ${text}`,
  slow: 'يستغرق الرد وقتاً أطول من المعتاد. ما زال المساعد يعمل عليه، ويمكنك إيقافه متى شئت.',
  greeting: 'ماذا تريد أن تعرف؟',
  purpose: 'هذا برنامج يجيبك كتابةً: يساعدك على اختيار منتج، ويشرح الطلب والدفع والعناية بالمنتجات والحرف الدمشقية.',
  /** For somebody who would rather ask a person: the ways are in lib/contact.ts. */
  person: 'تفضّل أن تسأل شخصاً؟',
  whatsapp: 'راسلنا على واتساب',
  call: 'اتصل بنا',
  signIn: 'سجّل الدخول',
  signedIn: 'سجّلت دخولك',
  askNow: 'أجب عن سؤالي الآن',
  /** Above a message that the assistant wrote for the customer. */
  letter: 'رسالتك إلى الفريق',
  review: 'راجع الرسالة وأرسلها',
  none: 'ليس أياً منها',
  back: 'العودة إلى الخيارات',
  /** Under a picture that was made. */
  changeIt: 'هل تريد أن تغيّر شيئاً؟ اكتبه لي.',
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
  askAbout: 'Ask the assistant about this product',
  about: (product: string) => `I have a question about “${product}”: `,
  mine: 'Your question:',
  its: 'The assistant:',
  label: 'Smart assistant window',
  title: 'Smart assistant',
  clear: 'Clear conversation',
  close: 'Close',
  question: 'Write your question',
  send: 'Send',
  stop: 'Stop the answer',
  typing: 'The assistant is typing',
  notSent: 'Your question did not arrive. Send it again',
  resendLabel: (text: string) => `Your question did not arrive. Send it again: ${text}`,
  slow: 'This reply is taking longer than usual. The assistant is still working on it, and you can stop it at any time.',
  greeting: 'What would you like to know?',
  purpose: 'This is a program that answers in writing. It helps you choose a product, and explains ordering, payment, caring for a product and the crafts of Damascus.',
  person: 'Prefer to ask a person?',
  whatsapp: 'Message us on WhatsApp',
  call: 'Call us',
  signIn: 'Sign in',
  signedIn: 'You are signed in',
  askNow: 'Answer my question now',
  letter: 'Your message to the team',
  review: 'Check the message and send it',
  none: 'None of these',
  back: 'Back to choices',
  changeIt: 'Would you like to change something? Write it to me.',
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
