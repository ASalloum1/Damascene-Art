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

const LINKED_RECORD_LABELS = {
  order: ['طلب', 'Order'],
  return_request: ['إرجاع', 'Return'],
  special_order: ['طلب مخصص', 'Custom order'],
  product_review: ['تقييم المنتج', 'Product review'],
  store_rating: ['تقييم المتجر', 'Store rating'],
};

// A custom order and a wholesale request share `special_order`; `order_type` tells them apart.
const WHOLESALE_LABELS = ['طلب جملة', 'Wholesale request'];

export function linkedRecordLabel(record, english) {
  if (!record) return null;
  const labels = record.type === 'special_order' && record.order_type === 'wholesale'
    ? WHOLESALE_LABELS
    : LINKED_RECORD_LABELS[record.type] ?? LINKED_RECORD_LABELS.special_order;
  return `${labels[english ? 1 : 0]} ${record.reference}`;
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
