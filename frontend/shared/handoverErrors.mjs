/** Why a press on an order's pieces came too late, by the server's `error_code` (ADR 0064). */
const WORDS = {
  'handover.already_received': ['أكّد المتجر الإلكتروني استلام هذه القطع قبل قليل، فلا يمكن التراجع عن تسليمها.', 'The online store has just confirmed receipt of these pieces, so the handoff can no longer be undone.'],
  'handover.taken_back': ['تراجع المصدر عن تسليم هذه القطع قبل تأكيدك، وهي ما زالت عنده.', 'The source took back its handoff before you confirmed. The pieces are still there.'],
  'handover.already_counted': ['أكّد شخص آخر استلام هذه القطع بعدد مختلف. راجع الطلب.', 'Someone else confirmed receipt of these pieces with another count. Check the order.'],
};

export const handoverErrors = (english) => Object.fromEntries(Object.entries(WORDS).map(([code, [ar, en]]) => [code, english ? en : ar]));
