// Copy and pure helpers for the #116 treasury correction dialogs (kept apart from components for fast refresh).
import { ApiError } from '../../api/adminApi.js';
import { cents } from './treasuryMoney.js';

export const CORRECTION_COPY = {
  ar: {
    countColumn: 'العدّ الفعلي',
    statement: 'كشف',
    noCount: 'بلا عدّ',
    matched: 'مطابق',
    diff: (amount) => `فرق ${amount}`,
    changed: (amount) => `تغيّر الرصيد (${amount})`,
    closedLabel: 'مسوّى',
    settleVariance: 'تسوية الفرق',
    countMatches: 'مطابق تماماً للرصيد المحسوب.',
    shortage: (amount, calculated) => `فرق نقص ${amount} عن المحسوب (${calculated}). يدخل خزينة الإدارة المبلغ المستلم فعلياً فقط.`,
    surplus: (amount, calculated) => `فرق زيادة ${amount} عن المحسوب (${calculated}).`,
    closeVariance: (amount) => `إغلاق الفرق بتسوية رصيد المتجر (${amount})`,
    closeVarianceHint: 'يطابق رصيد المتجر مع النقد الفعلي، أو اتركه غير مفعّل لمراجعته لاحقاً.',
    varianceReason: 'سبب الفرق (إلزامي)',
    varianceReasonPlaceholder: 'سبب مختصر لتوثيق التسوية...',
    varianceReasonRequired: 'اكتب سبب الفرق قبل التأكيد.',
    adjustmentTitle: (store) => `تسوية فرق جرد: ${store}`,
    adjustmentIntro: 'تُنشئ التسوية حركة مستقلة على خزينة المتجر فقط بسبب إلزامي، ويبقى العدّ الفعلي سجلاً تدقيقياً كما هو.',
    latestCount: 'آخر عدّ فعلي',
    countedAt: 'وقت العدّ',
    countedCash: 'النقد المعدود',
    calculatedAtCount: 'المحسوب لحظة العدّ',
    currentBalance: 'رصيد المتجر الآن',
    adjustmentAmount: 'حركة التسوية',
    balanceAfterAdjustment: 'رصيد المتجر بعد التسوية',
    confirmAdjustment: (amount) => `تثبيت تسوية ${amount}`,
    adjustmentSuccess: 'تم تسجيل تسوية فرق الجرد وإشعار مدير المتجر.',
    adjustmentNegative: 'التسوية ستجعل رصيد المتجر سالباً. راجع الحركات الحالية قبل التسوية.',
    reverse: 'عكس حركة',
    reversedLabel: 'معكوسة',
    reversalEntry: 'قيد عكسي',
    reverseTitle: (reference) => `عكس حركة (${reference})`,
    reverseIntro: 'تبقى الحركة الأصلية محفوظة في السجل وتُضاف حركة عكسية جديدة تعدّل الرصيد.',
    originalReference: 'المرجع الأصلي',
    movementType: 'نوع الحركة',
    affectedStore: 'المتجر المرتبط',
    originalNote: 'الملاحظة الأصلية',
    managementEffect: 'الأثر على خزينة الإدارة',
    storeEffect: (store) => `الأثر على ${store}`,
    managementInsufficient: (balance, amount) => `تعذّر العكس: رصيد خزينة الإدارة (${balance}) غير كافٍ لخصم ${amount} دون دفعها للسالب.`,
    storeInsufficient: (store, balance, amount) => `تعذّر العكس: رصيد ${store} (${balance}) غير كافٍ لخصم ${amount} دون دفعه للسالب.`,
    reverseReason: 'سبب القيد العكسي (إلزامي)',
    reverseReasonPlaceholder: 'اكتب سبب عكس الحركة لتوثيقه في السجل...',
    confirmReverse: (reference) => `تثبيت القيد العكسي لـ ${reference}`,
    reverseSuccess: (reference) => `تم تسجيل القيد العكسي للحركة ${reference} مع حفظ الحركة الأصلية في السجل.`,
    statementTitle: (store) => `تدقيق وكشف خزينة: ${store}`,
    statementDate: 'تاريخ الكشف',
    opening: 'رصيد بداية اليوم',
    incoming: 'داخل',
    outgoing: 'خارج',
    calculatedBalance: 'الرصيد المحسوب',
    managementMovementsTitle: 'حركات الإدارة على الخزينة',
    managementMovementsHint: 'مرتبة زمنياً من الأقدم للأحدث. القيد العكسي يضيف حركة مرتبطة ولا يحذف الأصل.',
    noManagementMovements: 'لا توجد حركات إدارة على خزينة هذا المتجر في التاريخ المحدد.',
    loadingStatement: 'جارٍ تحميل كشف الخزينة…',
    statementError: 'تعذّر تحميل كشف الخزينة.',
    close: 'إغلاق',
    cancel: 'إلغاء',
    saving: 'جارٍ الحفظ…',
    types: {
      treasury_withdrawal: 'سحب إلى خزينة الإدارة',
      site_cash_funding: 'تحويل عهدة من خزينة الإدارة',
      treasury_variance_adjustment: 'تسوية فرق جرد',
      movement_reversal: 'عكس حركة',
      management_treasury_spending: 'صرف من خزينة الإدارة',
      management_treasury_deposit: 'إيداع نقدي مباشر',
    },
    conflicts: {
      stale: 'تغيّر الرصيد. حدّثنا الأرصدة، راجع الأثر ثم أعد التأكيد.',
      notLatest: 'لم يعد هذا آخر عدّ فعلي للمتجر. تُسوّى الفروقات على آخر عدّ فقط.',
      alreadyAdjusted: 'سُوّي فرق هذا العدّ مسبقاً. اعكس التسوية الحالية أولاً إن أردت تسويته من جديد.',
      alreadyReversed: 'عُكست هذه الحركة مسبقاً.',
      keyReuse: 'تغيّرت بيانات الطلب بعد محاولة سابقة. راجع البيانات وأعد التأكيد.',
    },
    reverseError: 'تعذّر تسجيل القيد العكسي. راجع البيانات وحاول مجدداً.',
    adjustmentError: 'تعذّر تسجيل التسوية. راجع البيانات وحاول مجدداً.',
  },
  en: {
    countColumn: 'Cash count',
    statement: 'Statement',
    noCount: 'No count',
    matched: 'Matched',
    diff: (amount) => `Diff ${amount}`,
    changed: (amount) => `Changed (${amount})`,
    closedLabel: 'Adjusted',
    settleVariance: 'Adjust variance',
    countMatches: 'Count matches calculated balance cleanly.',
    shortage: (amount, calculated) => `Shortage of ${amount} vs calculated (${calculated}). Only the cash actually received enters Management Treasury.`,
    surplus: (amount, calculated) => `Surplus of ${amount} vs calculated (${calculated}).`,
    closeVariance: (amount) => `Close difference on site (${amount})`,
    closeVarianceHint: 'Matches the site book balance to the actual cash, or leave unchecked to review later.',
    varianceReason: 'Reason for difference (Required)',
    varianceReasonPlaceholder: 'Brief explanation...',
    varianceReasonRequired: 'Enter the reason for the difference before confirming.',
    adjustmentTitle: (store) => `Variance adjustment: ${store}`,
    adjustmentIntro: 'The adjustment posts a separate, reasoned movement on the store treasury only. The physical count stays unchanged as an audit record.',
    latestCount: 'Latest cash count',
    countedAt: 'Counted at',
    countedCash: 'Counted cash',
    calculatedAtCount: 'Calculated at count',
    currentBalance: 'Store balance now',
    adjustmentAmount: 'Adjustment movement',
    balanceAfterAdjustment: 'Store balance after adjustment',
    confirmAdjustment: (amount) => `Post adjustment ${amount}`,
    adjustmentSuccess: 'Variance adjustment recorded and the store manager notified.',
    adjustmentNegative: 'The adjustment would make the store balance negative. Review current movements first.',
    reverse: 'Reverse',
    reversedLabel: 'Reversed',
    reversalEntry: 'Reversal',
    reverseTitle: (reference) => `Reverse Movement (${reference})`,
    reverseIntro: 'The original movement stays in history and a new reversal entry offsets the balance.',
    originalReference: 'Original Reference',
    movementType: 'Movement Type',
    affectedStore: 'Affected Store',
    originalNote: 'Original Note',
    managementEffect: 'Management Treasury Effect',
    storeEffect: (store) => `${store} Effect`,
    managementInsufficient: (balance, amount) => `Cannot reverse: Management Treasury balance (${balance}) is insufficient to deduct ${amount}.`,
    storeInsufficient: (store, balance, amount) => `Cannot reverse: ${store} balance (${balance}) is insufficient to deduct ${amount}.`,
    reverseReason: 'Reversal Reason (Required)',
    reverseReasonPlaceholder: 'Explain why this movement is being reversed...',
    confirmReverse: (reference) => `Post Reversal for ${reference}`,
    reverseSuccess: (reference) => `Posted append-only reversal for ${reference}.`,
    statementTitle: (store) => `Treasury & Audit: ${store}`,
    statementDate: 'Statement date',
    opening: 'Opening balance',
    incoming: 'Incoming',
    outgoing: 'Outgoing',
    calculatedBalance: 'Calculated balance',
    managementMovementsTitle: 'Management Treasury Movements',
    managementMovementsHint: 'Chronological oldest-to-newest · Reversals create linked entries.',
    noManagementMovements: 'No management movements on this store treasury for the selected date.',
    loadingStatement: 'Loading treasury statement…',
    statementError: 'The treasury statement could not be loaded.',
    close: 'Close',
    cancel: 'Cancel',
    saving: 'Saving…',
    types: {
      treasury_withdrawal: 'Withdrawal to Management Treasury',
      site_cash_funding: 'Float Transfer from Management Treasury',
      treasury_variance_adjustment: 'Treasury Variance Adjustment',
      movement_reversal: 'Movement Reversal',
      management_treasury_spending: 'Management Disbursement',
      management_treasury_deposit: 'Direct Cash Deposit',
    },
    conflicts: {
      stale: 'The balance changed. Balances were refreshed; review the effect and confirm again.',
      notLatest: 'This is no longer the store\'s latest cash count. Only the latest count can be adjusted.',
      alreadyAdjusted: 'This count\'s variance is already adjusted. Reverse that adjustment first to adjust it again.',
      alreadyReversed: 'This movement has already been reversed.',
      keyReuse: 'The request changed after an earlier attempt. Review the details and confirm again.',
    },
    reverseError: 'The reversal could not be recorded. Review the details and try again.',
    adjustmentError: 'The adjustment could not be recorded. Review the details and try again.',
  },
};

/** Classifies a 409 from the correction endpoints; every other failure keeps its fallback. */
export function correctionConflict(error) {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const message = String(error.message || '');
  if (/latest cash count/i.test(message)) return 'notLatest';
  if (/already been adjusted/i.test(message)) return 'alreadyAdjusted';
  if (/already been reversed/i.test(message)) return 'alreadyReversed';
  if (/idempotency key/i.test(message)) return 'keyReuse';
  return 'stale';
}

/** True when the store's latest count has a variance that no active adjustment closed. */
export function hasOpenVariance(site) {
  const count = site.latest_count;
  return Boolean(count) && cents(count.variance_amount) !== 0 && !count.adjustment_reference;
}

/**
 * Normalizes a reversible row for the reverse dialog. Ledger rows carry the management view of the
 * amount; statement rows carry the store view. Both sides of a transfer reverse together.
 */
export function reversalTarget(row, perspective) {
  const amountCents = Math.abs(cents(row.signed_amount ?? row.amount));
  const signedCents = cents(row.signed_amount ?? row.amount);
  const type = row.type;
  let storeDelta = null;
  let managementDelta = null;
  if (type === 'treasury_withdrawal') { storeDelta = amountCents; managementDelta = -amountCents; }
  else if (type === 'site_cash_funding') { storeDelta = -amountCents; managementDelta = amountCents; }
  else if (type === 'treasury_variance_adjustment') storeDelta = perspective === 'store' ? -signedCents : null;
  else managementDelta = -signedCents;
  return {
    movementId: row.movement_id,
    reference: row.reference,
    type,
    storeId: row.store?.id ?? row.storeId ?? null,
    storeName: row.store?.name ?? row.storeName ?? null,
    note: row.note || '—',
    postedAt: row.posted_at,
    storeDelta,
    managementDelta,
  };
}

/** A reversal row's note names the reversed reference in the viewer's language. */
export function movementNote(movement, english) {
  const reversed = movement.reverses_reference ?? (movement.type === 'movement_reversal' ? movement.original_reference : null);
  if (!reversed) return movement.note || '—';
  return `${english ? 'Reverses' : 'عكس'} ${reversed}${movement.note ? `: ${movement.note}` : ''}`;
}
