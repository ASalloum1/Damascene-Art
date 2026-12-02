import { staffSession } from './browserStaffSession.mjs';

async function readEnvelope(response, fallbackMessage) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || fallbackMessage);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload?.data ?? {};
}

export async function fetchInternalContacts({ signal } = {}) {
  const response = await staffSession.request('/api/staff/internal-conversations/contacts', { signal });
  return readEnvelope(response, 'Unable to load internal messaging contacts.');
}

export async function fetchInternalConversations({ signal } = {}) {
  const response = await staffSession.request('/api/staff/internal-conversations', { signal });
  return readEnvelope(response, 'Unable to load internal conversations.');
}

export async function startInternalConversation(recipientUserId) {
  const response = await staffSession.request('/api/staff/internal-conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient_user_id: recipientUserId }),
  });
  return readEnvelope(response, 'Unable to start internal conversation.');
}

export async function fetchInternalConversation(conversationId, { signal } = {}) {
  const response = await staffSession.request(`/api/staff/internal-conversations/${conversationId}`, { signal });
  return readEnvelope(response, 'Unable to load conversation messages.');
}

export async function sendInternalMessage(conversationId, { body = '', image = null } = {}) {
  if (image) {
    const formData = new FormData();
    if (body && body.trim()) formData.append('body', body.trim());
    formData.append('image', image);
    const response = await staffSession.request(`/api/staff/internal-conversations/${conversationId}/messages`, {
      method: 'POST',
      body: formData,
    });
    return readEnvelope(response, 'Unable to send message.');
  }

  const response = await staffSession.request(`/api/staff/internal-conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: body.trim() }),
  });
  return readEnvelope(response, 'Unable to send message.');
}

export async function markInternalConversationRead(conversationId, lastReadMessageId = null) {
  const payload = lastReadMessageId ? { last_read_message_id: lastReadMessageId } : {};
  const response = await staffSession.request(`/api/staff/internal-conversations/${conversationId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readEnvelope(response, 'Unable to update read status.');
}

export async function fetchSupportCustomers({ signal } = {}) {
  const response = await staffSession.request('/api/staff/support-conversations/customers', { signal });
  return readEnvelope(response, 'Unable to load registered customers.');
}

export async function fetchSupportConversations({ signal } = {}) {
  const response = await staffSession.request('/api/staff/support-conversations', { signal });
  return readEnvelope(response, 'Unable to load customer support conversations.');
}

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
    const response = await staffSession.request('/api/staff/support-conversations', {
      method: 'POST',
      body: formData,
    });
    return readEnvelope(response, 'Unable to start support conversation.');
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
  const response = await staffSession.request('/api/staff/support-conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readEnvelope(response, 'Unable to start support conversation.');
}

export async function fetchSupportConversation(conversationId, { signal } = {}) {
  const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}`, { signal });
  return readEnvelope(response, 'Unable to load support conversation.');
}

export async function sendSupportMessage(conversationId, { body = '', image = null } = {}) {
  if (image) {
    const formData = new FormData();
    if (body && body.trim()) formData.append('body', body.trim());
    formData.append('image', image);
    const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}/messages`, {
      method: 'POST',
      body: formData,
    });
    return readEnvelope(response, 'Unable to send support reply.');
  }

  const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: body.trim() }),
  });
  return readEnvelope(response, 'Unable to send support reply.');
}

export async function claimSupportConversation(conversationId, { takeover = false } = {}) {
  const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ takeover }),
  });
  return readEnvelope(response, 'Unable to claim support conversation.');
}

export async function releaseSupportConversation(conversationId) {
  const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return readEnvelope(response, 'Unable to release support conversation.');
}

export async function updateSupportConversationStatus(conversationId, status) {
  const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return readEnvelope(response, 'Unable to update support conversation status.');
}

export async function markSupportConversationRead(conversationId, lastReadMessageId = null) {
  const payload = lastReadMessageId ? { last_read_message_id: lastReadMessageId } : {};
  const response = await staffSession.request(`/api/staff/support-conversations/${conversationId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readEnvelope(response, 'Unable to update support read status.');
}

export async function fetchFulfillmentMessages({ signal } = {}) {
  const response = await staffSession.request('/api/staff/fulfillment-messages', { signal });
  return readEnvelope(response, 'Unable to load fulfillment messages.');
}

export async function sendFulfillmentMessage(allocationId, body) {
  const response = await staffSession.request(`/api/staff/fulfillment-messages/${allocationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: body.trim() }),
  });
  return readEnvelope(response, 'Unable to send fulfillment message.');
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
