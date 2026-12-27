import { isolateText } from './textDirection.js';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { transferQty } from './StockTransferParts.jsx';

export function transferSuccess(english, action, transfer, amount, admin = false) {
  const { reference } = transfer;
  if (action === 'create') {
    return english
      ? `Transfer ${reference} created. The actual sender confirms dispatch before the quantity is reserved.`
      : `أُنشئ التحويل ${reference}. المرسل الفعلي يؤكد الإرسال قبل حجز الكمية.`;
  }
  if (action === 'ship') {
    return english
      ? `Dispatch confirmed for ${reference}. The quantity stays reserved outside available stock.`
      : `تأكد إرسال ${reference}. الكمية بقيت محجوزة خارج المتاح للبيع.`;
  }
  if (action === 'receipt') {
    const received = transferQty(amount, english, { afterPreposition: true });
    const missing = transferQty(transfer.outstanding_quantity, english);
    // The missing pieces of a customer's order go to the order that waits for them, not into the stock (ADR 0064).
    if (transfer.events?.at(-1)?.type === 'receipt_for_order') {
      return english ? `Received ${received} for order ${transfer.order_number}.` : `استلمنا ${received} للطلب ${transfer.order_number}.`;
    }
    return transfer.status === 'shortage'
      ? (english
        ? `Received ${received} for ${reference}. Remaining ${missing} ${transfer.outstanding_quantity === 1 ? 'stays' : 'stay'} reserved under verification.`
        : `استلمنا ${received} من ${reference}. قيد التحقق: ${missing}، وتبقى الكمية محجوزة.`)
      : (english ? `Transfer ${reference} completed. Stock moved from source to destination once.` : `اكتمل استلام ${reference}. خُصمت الكمية المستلمة من المصدر وأُضيفت إلى الوجهة مرة واحدة.`);
  }
  if (action === 'cancel') {
    return english ? `Transfer ${reference} cancelled. No stock moved.` : `أُلغي التحويل ${reference}. لم تتحرك أي كمية.`;
  }
  if (action === 'resolve-found' && transfer.events?.at(-1)?.type === 'found_for_order') {
    const found = transferQty(amount, english, { afterPreposition: true });
    return english ? `Returned ${found} to order ${transfer.order_number}, to be prepared.` : `وافقت على إعادة ${found} إلى الطلب ${transfer.order_number}، ليجهّزها المرسل.`;
  }
  if (action === 'report-found') {
    const found = transferQty(amount, english, { afterPreposition: true });
    if (transfer.never_left) {
      if (admin) return english ? `Reported ${found} found for order ${transfer.order_number}. Approve it to close the shortage.` : `أُبلغ عن العثور على ${found} للطلب ${transfer.order_number}. اعتمد الموجود لإغلاق النقص.`;
      return english ? `Reported ${found} as found. Waiting for the Stores Manager’s approval.` : `أُبلغ عن العثور على ${found}. بانتظار اعتماد مدير المتاجر.`;
    }
    if (admin) return english ? `Reported ${found} found on ${reference}. Approve the release to close the shortage.` : `أُبلغ عن العثور على ${found} في ${reference}. اعتمد فك الحجز لإغلاق النقص.`;
    return english ? `Reported ${found} as found. The Stores Manager approves releasing it.` : `أُبلغ عن العثور على ${found}. فك الحجز بانتظار اعتماد مدير المتاجر.`;
  }
  return english ? `Transfer ${reference} updated` : `تم تحديث التحويل ${reference}`;
}

export function cancellationMessage(transfer, english) {
  if (!transfer) return '';
  const item = `${transfer.reference} (${isolateText(transfer.product_name)}${english ? ',' : '،'} ${transferQty(transfer.quantity, english)})`;
  const message = english
    ? `Transfer ${item} will be cancelled before dispatch, and no stock will move. This cannot be undone.`
    : `سيُلغى التحويل ${item} قبل إرساله، ولن تتحرك أي كمية. لا يمكن التراجع عن الإلغاء.`;
  if (!transfer.request_number) return message;
  return english
    ? `${message} Restock request ${transfer.request_number} opens again for the quantity that will not arrive, so you can supply it from another source.`
    : `${message} سيعود طلب التزويد ${transfer.request_number} مفتوحًا بالكمية التي لن تصل، لتوفّرها من مصدر آخر.`;
}

export function transferFailure(error, english, action, admin = false) {
  const tx = (ar, en) => (english ? en : ar);
  const lang = english ? 'en' : 'ar';
  if (action === 'cancel') {
    return apiErrorMessage(error, {
      lang,
      byCode: {
        'transfer.not_cancellable': admin
          ? tx('غادر هذا التحويل موقع الإرسال أو أُلغي من قبل، فلم يعد ممكنًا إلغاؤه. حدّث الصفحة.', 'This transfer has left its sender or was already cancelled, so it can no longer be cancelled. Refresh the page.')
          : tx('غادر هذا التحويل موقعك أو أُلغي من قبل، فلم يعد ممكنًا إلغاؤه. حدّث الصفحة.', 'This transfer has left your location or was already cancelled, so it can no longer be cancelled. Refresh the page.'),
      },
      byStatus: admin ? {} : { 403: tx('هذا التحويل وجّهه مدير المتاجر، فيلغيه هو وحده.', 'The Stores Manager directed this transfer, so only they can cancel it.') },
      fallback: tx('تعذّر إلغاء التحويل. أعد المحاولة.', 'Could not cancel the transfer. Try again.'),
    });
  }
  const creating = action === 'create';
  const conflict = creating
    ? tx('تغيّر الرصيد أو بيانات التحويل غير صالحة. راجع الكمية والوجهة.', 'Stock changed or the transfer details are invalid. Check the quantity and destination.')
    : tx('تغيّر التحويل أو الرصيد. حدّث الصفحة وراجع الكمية.', 'The transfer or stock changed. Refresh the page and check the quantity.');
  return apiErrorMessage(error, {
    lang, byStatus: { 409: conflict, 422: conflict },
    fallback: creating
      ? tx('تعذّر إنشاء التحويل. أعد المحاولة.', 'Could not create the transfer. Try again.')
      : tx('تعذّر تحديث التحويل. أعد المحاولة.', 'Could not update the transfer. Try again.'),
  });
}
