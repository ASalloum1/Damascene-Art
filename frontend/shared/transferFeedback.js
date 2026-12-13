import { apiErrorMessage } from './apiErrorMessages.mjs';
import { transferQty } from './StockTransferParts.jsx';

export function cancellationMessage(transfer, english) {
  if (!transfer) return '';
  const item = `${transfer.reference} (${transfer.product_name}${english ? ',' : '،'} ${transferQty(transfer.quantity, english)})`;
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
      byStatus: admin ? {} : { 403: tx('هذا التحويل وجّهه مدير المتاجر، فيلغيه هو وحده.', 'The stores manager directed this transfer, so only they can cancel it.') },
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
