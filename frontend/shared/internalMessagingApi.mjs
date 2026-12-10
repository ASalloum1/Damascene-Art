import { createApiError } from './apiErrorMessages.mjs';
import { staffSession } from './browserStaffSession.mjs';

// #243: a failed request throws the page's own copy (Arabic, or English on an English page),
// never the server's `message`, which stays on `serverMessage` for logs. Each call names what
// failed; a status or field it knows better gets its own line, the rest use the shared copy.

const SERVER_STATUSES = [500, 502, 503, 504];

const IMAGE_REJECTED = {
  ar: 'الصورة غير مقبولة: الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.',
  en: 'The image was not accepted: use JPEG, PNG, or WebP up to 5 MB.',
};
const EMPTY_MESSAGE = {
  ar: 'اكتب رسالة أو أرفق صورة قبل الإرسال.',
  en: 'Write a message or attach an image before sending.',
};
const READ_STATUS = { ar: 'تعذّر تحديث حالة القراءة.', en: 'Unable to update read status.' };

function englishPage() {
  const lang = globalThis.document?.documentElement?.lang;
  return typeof lang === 'string' && lang.toLowerCase().startsWith('en');
}

function errorOptions({ failed, byStatus = {}, byField = {} }) {
  const pick = (copy) => (englishPage() ? copy.en : copy.ar);
  const action = pick(failed);
  const statuses = Object.fromEntries(SERVER_STATUSES.map((status) => [status, action]));
  for (const [status, copy] of Object.entries(byStatus)) statuses[status] = pick(copy);
  const fields = Object.fromEntries(Object.entries(byField).map(([field, copy]) => [field, pick(copy)]));
  return { byStatus: statuses, byField: fields, fallback: action };
}

function isAbort(error, signal) {
  return error?.name === 'AbortError' || Boolean(signal?.aborted);
}

async function send(path, init, copy) {
  let response;
  try {
    response = await staffSession.request(path, init);
  } catch (error) {
    if (isAbort(error, init?.signal)) throw error;
    const failure = createApiError(0, null, errorOptions(copy));
    failure.cause = error;
    throw failure;
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw createApiError(response.status, payload, errorOptions(copy));
  }
  return payload?.data ?? {};
}

function postJson(body) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export async function fetchInternalContacts({ signal } = {}) {
  return send('/api/staff/internal-conversations/contacts', { signal }, {
    failed: { ar: 'تعذّر تحميل قائمة المدراء.', en: 'Failed to load staff contacts.' },
  });
}

export async function fetchInternalConversations({ signal } = {}) {
  return send('/api/staff/internal-conversations', { signal }, {
    failed: { ar: 'تعذّر تحميل المحادثات.', en: 'Failed to load conversations.' },
  });
}

export async function startInternalConversation(recipientUserId) {
  return send('/api/staff/internal-conversations', postJson({ recipient_user_id: recipientUserId }), {
    failed: { ar: 'تعذّر بدء المحادثة.', en: 'Unable to start conversation.' },
    byStatus: {
      422: {
        ar: 'لا يمكن بدء محادثة مع هذا المدير، ربما لم يعد حسابه نشطاً. حدّث القائمة ثم أعد المحاولة.',
        en: 'You cannot start a conversation with this manager. The account may no longer be active. Refresh the list and try again.',
      },
    },
  });
}

export async function fetchInternalConversation(conversationId, { signal } = {}) {
  return send(`/api/staff/internal-conversations/${conversationId}`, { signal }, {
    failed: { ar: 'تعذّر تحميل الرسائل.', en: 'Failed to load messages.' },
  });
}

const SEND_INTERNAL = {
  failed: { ar: 'تعذّر إرسال الرسالة.', en: 'Failed to send message.' },
  byStatus: { 422: EMPTY_MESSAGE },
  byField: { image: IMAGE_REJECTED, body: { ar: 'الرسالة أطول من المسموح (5000 حرف).', en: 'The message is longer than allowed (5000 characters).' } },
};

export async function sendInternalMessage(conversationId, { body = '', image = null } = {}) {
  if (image) {
    const formData = new FormData();
    if (body && body.trim()) formData.append('body', body.trim());
    formData.append('image', image);
    return send(`/api/staff/internal-conversations/${conversationId}/messages`, { method: 'POST', body: formData }, SEND_INTERNAL);
  }

  return send(`/api/staff/internal-conversations/${conversationId}/messages`, postJson({ body: body.trim() }), SEND_INTERNAL);
}

export async function markInternalConversationRead(conversationId, lastReadMessageId = null) {
  const payload = lastReadMessageId ? { last_read_message_id: lastReadMessageId } : {};
  return send(`/api/staff/internal-conversations/${conversationId}/read`, postJson(payload), { failed: READ_STATUS });
}

export async function fetchSupportCustomers({ signal } = {}) {
  return send('/api/staff/support-conversations/customers', { signal }, {
    failed: { ar: 'تعذّر تحميل قائمة الزبائن.', en: 'Failed to load customers.' },
  });
}

export async function fetchSupportConversations({ signal } = {}) {
  return send('/api/staff/support-conversations', { signal }, {
    failed: { ar: 'تعذّر تحميل صندوق الدعم.', en: 'Failed to load support inbox.' },
  });
}

const START_SUPPORT = {
  failed: { ar: 'تعذّر بدء محادثة الدعم.', en: 'Failed to start support conversation.' },
  byStatus: {
    404: { ar: 'السجل المرتبط بالمحادثة غير موجود، ربما حُذف للتو.', en: 'The record linked to the conversation was not found. It may have just been deleted.' },
    422: { ar: 'اختر زبوناً نشطاً واكتب الموضوع ورسالة أو أرفق صورة.', en: 'Choose an active customer, write the subject, and add a message or an image.' },
  },
  byField: {
    image: IMAGE_REJECTED,
    subject: { ar: 'الموضوع مطلوب ويجب ألا يتجاوز الطول المسموح.', en: 'The subject is required and must not exceed the allowed length.' },
    body: { ar: 'الرسالة أطول من المسموح.', en: 'The message is longer than allowed.' },
    customer_user_id: { ar: 'اختر زبوناً من القائمة.', en: 'Choose a customer from the list.' },
  },
};

export async function startSupportConversation({
  customerUserId,
  subject,
  body = '',
  image = null,
  linkedType = null,
  linkedId = null,
}) {
  if (image) {
    const formData = new FormData();
    formData.append('customer_user_id', String(customerUserId));
    formData.append('subject', subject.trim());
    if (body && body.trim()) formData.append('body', body.trim());
    if (linkedType && linkedId) {
      formData.append('linked_type', linkedType);
      formData.append('linked_id', String(linkedId));
    }
    formData.append('image', image);
    return send('/api/staff/support-conversations', { method: 'POST', body: formData }, START_SUPPORT);
  }

  const payload = {
    customer_user_id: Number(customerUserId),
    subject: subject.trim(),
    body: body.trim(),
  };
  if (linkedType && linkedId) {
    payload.linked_type = linkedType;
    payload.linked_id = Number(linkedId);
  }
  return send('/api/staff/support-conversations', postJson(payload), START_SUPPORT);
}

export async function fetchSupportConversation(conversationId, { signal } = {}) {
  return send(`/api/staff/support-conversations/${conversationId}`, { signal }, {
    failed: { ar: 'تعذّر تحميل محادثة الدعم.', en: 'Failed to load support conversation.' },
  });
}

const SEND_SUPPORT = {
  failed: { ar: 'تعذّر إرسال الرد.', en: 'Failed to send reply.' },
  byStatus: {
    409: {
      ar: 'لا يمكن الرد الآن: المحادثة مغلقة أو استلمها مدير آخر. حدّثها ثم أعد المحاولة.',
      en: 'You cannot reply now: the conversation is closed or another manager claimed it. Refresh it and try again.',
    },
    422: EMPTY_MESSAGE,
  },
  byField: { image: IMAGE_REJECTED, body: { ar: 'الرسالة أطول من المسموح.', en: 'The message is longer than allowed.' } },
};

export async function sendSupportMessage(conversationId, { body = '', image = null } = {}) {
  if (image) {
    const formData = new FormData();
    if (body && body.trim()) formData.append('body', body.trim());
    formData.append('image', image);
    return send(`/api/staff/support-conversations/${conversationId}/messages`, { method: 'POST', body: formData }, SEND_SUPPORT);
  }

  return send(`/api/staff/support-conversations/${conversationId}/messages`, postJson({ body: body.trim() }), SEND_SUPPORT);
}

export async function claimSupportConversation(conversationId, { takeover = false } = {}) {
  return send(`/api/staff/support-conversations/${conversationId}/claim`, postJson({ takeover }), {
    failed: { ar: 'تعذّر استلام المحادثة.', en: 'Unable to claim conversation.' },
    byStatus: {
      409: {
        ar: 'لا يمكن استلام المحادثة: إما أنها مغلقة أو استلمها مدير آخر.',
        en: 'You cannot claim this conversation: it is closed or another manager claimed it.',
      },
    },
  });
}

export async function releaseSupportConversation(conversationId) {
  return send(`/api/staff/support-conversations/${conversationId}/release`, postJson({}), {
    failed: { ar: 'تعذّر إلغاء الاستلام.', en: 'Unable to release conversation.' },
    byStatus: {
      403: {
        ar: 'فقط المدير الذي استلم المحادثة أو مسؤول النظام يمكنه إلغاء استلامها.',
        en: 'Only the manager who claimed the conversation or an Admin can release it.',
      },
    },
  });
}

export async function updateSupportConversationStatus(conversationId, status) {
  return send(`/api/staff/support-conversations/${conversationId}/status`, postJson({ status }), {
    failed: { ar: 'تعذّر تحديث حالة المحادثة.', en: 'Unable to update status.' },
    byStatus: {
      409: {
        ar: 'فقط المدير الذي استلم المحادثة أو مسؤول النظام يمكنه إغلاقها.',
        en: 'Only the manager who claimed the conversation or an Admin can close it.',
      },
    },
  });
}

export async function markSupportConversationRead(conversationId, lastReadMessageId = null) {
  const payload = lastReadMessageId ? { last_read_message_id: lastReadMessageId } : {};
  return send(`/api/staff/support-conversations/${conversationId}/read`, postJson(payload), { failed: READ_STATUS });
}

export async function fetchFulfillmentMessages({ signal } = {}) {
  return send('/api/staff/fulfillment-messages', { signal }, {
    failed: { ar: 'تعذّر تحميل رسائل التجهيز.', en: 'Failed to load fulfillment messages.' },
  });
}

export async function sendFulfillmentMessage(allocationId, body) {
  return send(`/api/staff/fulfillment-messages/${allocationId}/messages`, postJson({ body: body.trim() }), {
    failed: { ar: 'تعذّر إرسال رسالة التجهيز.', en: 'Failed to send fulfillment message.' },
    byStatus: { 422: { ar: 'اكتب نص الرسالة قبل الإرسال.', en: 'Write the message before sending.' } },
    byField: { body: { ar: 'اكتب نص الرسالة قبل الإرسال، بما لا يتجاوز 5000 حرف.', en: 'Write the message before sending, up to 5000 characters.' } },
  });
}

export function createStaffEchoAuthorizer() {
  return (channel) => ({
    authorize(socketId, callback) {
      staffSession
        .request('/api/staff/broadcasting/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            socket_id: socketId,
            channel_name: channel.name,
          }),
        })
        .then(async (response) => {
          const data = await response.json().catch(() => null);
          if (!response.ok || !data) {
            callback(new Error(data?.message || `Channel authorization failed (${response.status}).`), null);
            return;
          }
          callback(null, data);
        })
        .catch((error) => {
          callback(error instanceof Error ? error : new Error('Channel authorization failed.'), null);
        });
    },
  });
}

export function extractConversationIdFromLink(link) {
  return extractMessageLinkTarget(link)?.conversationId ?? null;
}

export function extractMessageLinkTarget(link) {
  if (!link || typeof link !== 'string') return null;
  try {
    const parsed = new URL(link, window.location.origin);
    const id = parsed.searchParams.get('conversation');
    if (!id || !/^\d+$/.test(id)) return null;
    const rawTab = parsed.searchParams.get('tab');
    return {
      tab: rawTab === 'support' ? 'support' : 'internal',
      conversationId: Number(id),
    };
  } catch {
    return null;
  }
}
