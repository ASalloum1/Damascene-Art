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
  if (!link || typeof link !== 'string') return null;
  try {
    const parsed = new URL(link, window.location.origin);
    const id = parsed.searchParams.get('conversation');
    if (id && /^\d+$/.test(id)) return Number(id);
    return null;
  } catch {
    return null;
  }
}
