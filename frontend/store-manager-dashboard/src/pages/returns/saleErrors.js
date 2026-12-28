import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { expiredSaleMessage } from '../returnVisit.js';

/** Why an in-store sale or its return cannot go on. */
export function saleErrorText(error, t) {
  return apiErrorMessage(error, {
    lang: t('ar', 'en'),
    byCode: {
      pos_amounts: t('مبالغ الفاتورة المحفوظة بحاجة لمراجعة.', 'The saved invoice amounts need review.'),
      pos_wrong_store: t('يمكن إرجاع هذه الفاتورة في الفرع الذي باع فقط.', 'Return this invoice at the selling branch only.'),
      pos_expired: expiredSaleMessage(t),
      pos_stale: t('تغيّرت المسودة. افتحها من جديد.', 'The draft changed. Reopen it.'),
      pos_cash: t('المبلغ أكبر من رصيد خزينة الفرع.', 'The refund exceeds the branch cash balance.'),
      pos_product_deleted: t('حُذف المنتج ولا يمكن إرجاعه.', 'This product was deleted and cannot be returned.'),
      pos_share: t('يجب أن يكون مبلغ الردّ ضمن نصيب القطعة.', 'The refund must be within the piece’s share.'),
      pos_unavailable: t('لم تعد القطعة متاحة للإرجاع. راجع الفاتورة.', 'This piece is no longer available. Review the invoice.'),
    },
    byStatus: { 404: t('لم نجد الفاتورة أو المسودة.', 'Invoice or draft not found.') },
    byField: { invoice: t('أدخل رقم فاتورة يبدأ بـ POS-.', 'Enter an invoice number beginning with POS-.') },
  });
}
