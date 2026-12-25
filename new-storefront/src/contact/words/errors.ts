import type { ErrorWords } from '../../lib/answer';

const image: [string, string] = [
  'لم تُقبل الصورة: يجب أن تكون بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز 5 ميغابايت.',
  'The image was not accepted: use a JPG, PNG or WEBP file of up to 5 MB.',
];
/** What to say for each request that fails. The server's own message never reaches the page. */
export const SUPPORT_ERRORS = {
  records: { fallback: ['تعذّر تحميل طلباتك وطلبات الإرجاع.', 'Could not load your orders and requests.'] },
  list: { fallback: ['تعذّر تحميل محادثات الدعم.', 'Could not load your support conversations.'] },
  thread: { fallback: ['تعذّر تحميل المحادثة.', 'Could not load the conversation.'] },
  message: {
    byField: {
      subject: ['الموضوع طويل جداً، اختصره ثم أعد المحاولة.', 'The subject is too long. Shorten it and try again.'],
      message: ['الرسالة طويلة جداً، اختصرها ثم أعد المحاولة.', 'The message is too long. Shorten it and try again.'],
      image,
    },
    fallback: ['تعذّر إرسال رسالتك. أعد المحاولة.', 'Your message was not sent. Try again.'],
  },
  reply: {
    byField: { body: ['الرد طويل جداً، اختصره ثم أعد المحاولة.', 'The reply is too long. Shorten it and try again.'], image },
    fallback: ['تعذّر إرسال الرد.', 'Could not send the reply.'],
  },
} satisfies Record<string, ErrorWords>;
