import { customerFetch } from './customerAuth.js';
import { customerErrorMessage, localizeCopy, readCustomerResponse } from '../utils/customerApi.js';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';

// The page's copy for each failed request, in Arabic and English (#243). The
// server's own message never reaches the page.
const IMAGE_REJECTED = {
  ar: 'لم تُقبل الصورة: يجب أن تكون بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز 5 ميغابايت.',
  en: 'The image was not accepted: use a JPG, PNG or WEBP file of up to 5 MB.',
};
const COPY = {
  linkables: { fallback: { ar: 'تعذّر تحميل طلباتك وطلبات الإرجاع.', en: 'Unable to load your orders and requests.' } },
  conversations: { fallback: { ar: 'تعذّر تحميل محادثات الدعم.', en: 'Unable to load your support conversations.' } },
  conversation: { fallback: { ar: 'تعذّر تحميل المحادثة.', en: 'Unable to load the support conversation.' } },
  contactUs: {
    byField: {
      subject: { ar: 'الموضوع طويل جداً، اختصره ثم أعد المحاولة.', en: 'The subject is too long. Shorten it and try again.' },
      message: { ar: 'الرسالة طويلة جداً، اختصرها ثم أعد المحاولة.', en: 'The message is too long. Shorten it and try again.' },
      image: IMAGE_REJECTED,
    },
    fallback: { ar: 'فشل إرسال رسالتك. حاول مرة أخرى لاحقاً.', en: 'Failed to send your support request.' },
  },
  reply: {
    byField: {
      body: { ar: 'الرد طويل جداً، اختصره ثم أعد المحاولة.', en: 'The reply is too long. Shorten it and try again.' },
      image: IMAGE_REJECTED,
    },
    fallback: { ar: 'تعذّر إرسال الرد.', en: 'Failed to send the reply.' },
  },
  read: { fallback: { ar: 'تعذّر تحديث حالة القراءة.', en: 'Unable to update the read status.' } },
};

async function readEnvelope(response, copy) {
  try {
    const payload = await readCustomerResponse(response, copy);
    return payload?.data ?? {};
  } catch (error) {
    // For supportErrorCopy, which words the failure again in the other language.
    if (error && typeof error === 'object') error.copy = copy;
    throw error;
  }
}

/**
 * What to show for a failed support request, as `{ ar, en }`: a message that stays on the page
 * follows a language switch (#179). `fallback` is the page's own `{ ar, en }` copy.
 */
export function supportErrorCopy(error, fallback) {
  const inLanguage = (lang) => (error?.copy
    ? apiErrorMessage({ status: error.status, body: error.body }, localizeCopy({ ...error.copy, lang }))
    : customerErrorMessage(error, { lang, fallback }));
  return { ar: inLanguage('ar'), en: inLanguage('en') };
}

export async function fetchCustomerSupportLinkables({ signal } = {}) {
  const response = await customerFetch('/api/customers/support-conversations/linkables', { signal });
  return readEnvelope(response, COPY.linkables);
}

export async function fetchCustomerSupportConversations({ signal } = {}) {
  const response = await customerFetch('/api/customers/support-conversations', { signal });
  return readEnvelope(response, COPY.conversations);
}

export async function fetchCustomerSupportConversation(conversationId, { signal } = {}) {
  const response = await customerFetch(`/api/customers/support-conversations/${conversationId}`, { signal });
  return readEnvelope(response, COPY.conversation);
}

export async function submitContactUsSupport({
  subject,
  message,
  description = '',
  linkedType = null,
  linkedId = null,
  image = null,
}) {
  if (image) {
    const formData = new FormData();
    formData.append('subject', subject.trim());
    formData.append('message', message.trim());
    if (description.trim()) formData.append('description', description.trim());
    if (linkedType && linkedId) {
      formData.append('linked_type', linkedType);
      formData.append('linked_id', String(linkedId));
    }
    formData.append('image', image);
    const response = await customerFetch('/api/customers/contact-us', {
      method: 'POST',
      body: formData,
    });
    return readEnvelope(response, COPY.contactUs);
  }

  const payload = {
    subject: subject.trim(),
    message: message.trim(),
    description: description.trim() || undefined,
  };
  if (linkedType && linkedId) {
    payload.linked_type = linkedType;
    payload.linked_id = Number(linkedId);
  }
  const response = await customerFetch('/api/customers/contact-us', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readEnvelope(response, COPY.contactUs);
}

export async function sendCustomerSupportMessage(conversationId, { body = '', image = null } = {}) {
  if (image) {
    const formData = new FormData();
    if (body && body.trim()) formData.append('body', body.trim());
    formData.append('image', image);
    const response = await customerFetch(`/api/customers/support-conversations/${conversationId}/messages`, {
      method: 'POST',
      body: formData,
    });
    return readEnvelope(response, COPY.reply);
  }

  const response = await customerFetch(`/api/customers/support-conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: body.trim() }),
  });
  return readEnvelope(response, COPY.reply);
}

export async function markCustomerSupportRead(conversationId, lastReadMessageId = null) {
  const payload = lastReadMessageId ? { last_read_message_id: lastReadMessageId } : {};
  const response = await customerFetch(`/api/customers/support-conversations/${conversationId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readEnvelope(response, COPY.read);
}
