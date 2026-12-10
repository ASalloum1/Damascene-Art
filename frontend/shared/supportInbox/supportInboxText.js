// Text the «دعم الزبائن» tab derives from a conversation: times, linked records,
// list previews and the claim groups.

export function formatSupportTime(isoString, english) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(english ? 'en-US' : 'ar-EG-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function linkedRecordLabel(record, english) {
  if (!record) return null;
  const typeLabel = record.type === 'order'
    ? (english ? 'Order' : 'طلب')
    : record.type === 'return_request'
      ? (english ? 'Return' : 'إرجاع')
      : (english ? 'Special order' : 'طلب خاص');
  return `${typeLabel} ${record.reference}`;
}

export function previewText(conv, english) {
  return conv.last_message?.body
    || (conv.last_message?.attachments?.length
      ? (english ? 'Image attachment' : 'صورة مرفقة')
      : (english ? 'No messages yet' : 'لا توجد رسائل بعد'));
}

/** The inbox grouped by what needs doing: waiting to be claimed, claimed by you, with a colleague, closed. */
export function supportGroups(items, currentUserId) {
  const me = Number(currentUserId);
  const open = items.filter((c) => c.status !== 'closed');
  return [
    { key: 'unclaimed', title: ['تنتظر الاستلام', 'Waiting to be claimed'], items: open.filter((c) => !c.claimed_by) },
    { key: 'mine', title: ['مستلمة منك', 'Claimed by you'], items: open.filter((c) => c.claimed_by && Number(c.claimed_by.id) === me) },
    { key: 'others', title: ['مع زميل', 'With a colleague'], items: open.filter((c) => c.claimed_by && Number(c.claimed_by.id) !== me) },
    { key: 'closed', title: ['مغلقة', 'Closed'], items: items.filter((c) => c.status === 'closed'), collapsible: true },
  ];
}
