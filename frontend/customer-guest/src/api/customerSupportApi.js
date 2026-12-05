import { customerFetch } from './customerAuth.js';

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

export async function fetchCustomerSupportLinkables({ signal } = {}) {
  const response = await customerFetch('/api/customers/support-conversations/linkables', { signal });
  return readEnvelope(response, 'Unable to load your orders and requests.');
}

export async function fetchCustomerSupportConversations({ signal } = {}) {
  const response = await customerFetch('/api/customers/support-conversations', { signal });
  return readEnvelope(response, 'Unable to load your support conversations.');
}

export async function fetchCustomerSupportConversation(conversationId, { signal } = {}) {
  const response = await customerFetch(`/api/customers/support-conversations/${conversationId}`, { signal });
  return readEnvelope(response, 'Unable to load support conversation.');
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
    return readEnvelope(response, 'Unable to send support message.');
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
  return readEnvelope(response, 'Unable to send support message.');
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
    return readEnvelope(response, 'Unable to send reply.');
  }

  const response = await customerFetch(`/api/customers/support-conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: body.trim() }),
  });
  return readEnvelope(response, 'Unable to send reply.');
}

export async function markCustomerSupportRead(conversationId, lastReadMessageId = null) {
  const payload = lastReadMessageId ? { last_read_message_id: lastReadMessageId } : {};
  const response = await customerFetch(`/api/customers/support-conversations/${conversationId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readEnvelope(response, 'Unable to update read status.');
}
