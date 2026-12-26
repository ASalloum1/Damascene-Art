// Copy and pure helpers for the #116 treasury correction dialogs (kept apart from components for fast refresh).
import { isolateText } from '../../../../shared/textDirection.js';
import { countWords } from '../../../../shared/countWords.mjs';
import { describeCashCountStatus } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { serverMessageOf } from '../../../../shared/apiErrorMessages.mjs';
import { ApiError } from '../../api/adminApi.js';
import { cents } from './treasuryMoney.js';

export const CORRECTION_COPY = {
  ar: {
    lastCount: 'آخر عدّ',
    difference: 'الفرق',
    wrongCounts: 'خزائن فيها فرق',
    missingCounts: (count) => `${countWords('till', count)} بلا عدّ`,
    closedLabel: 'مسوّى',
    adjustVariance: 'تسوية الفرق',
    expectedThen: 'المحسوب وقتها',
    matchedThen: 'مطابق وقت العدّ',
    varianceReason: 'سبب الفرق (إلزامي)',
    varianceReasonPlaceholder: 'سبب مختصر لتوثيق التسوية…',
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
    reverseAdjustment: 'عكس التسوية',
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
    reverseReasonPlaceholder: 'اكتب سبب عكس الحركة لتوثيقه في السجل…',
    confirmReverse: (reference) => `تثبيت القيد العكسي لـ ${reference}`,
    reverseSuccess: (reference) => `تم تسجيل القيد العكسي للحركة ${reference} مع حفظ الحركة الأصلية في السجل.`,
    cancel: 'إلغاء',
    saving: 'جارٍ الحفظ…',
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
    lastCount: 'Last count',
    difference: 'Difference',
    wrongCounts: 'Tills with a difference',
    missingCounts: (count) => `${countWords('till', count, 'en')} not counted`,
    closedLabel: 'Adjusted',
    adjustVariance: 'Adjust variance',
    expectedThen: 'Calculated then:',
    matchedThen: 'Matched when counted',
    varianceReason: 'Reason for difference (Required)',
    varianceReasonPlaceholder: 'Brief explanation…',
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
    reverseAdjustment: 'Reverse adjustment',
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
    reverseReasonPlaceholder: 'Explain why this movement is being reversed…',
    confirmReverse: (reference) => `Post Reversal for ${reference}`,
    reverseSuccess: (reference) => `Posted append-only reversal for ${reference}.`,
    cancel: 'Cancel',
    saving: 'Saving…',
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

/**
 * Classifies a 409 from the correction endpoints by the server's text (kept on `serverMessage`,
 * never shown); every other failure keeps its fallback.
 */
export function correctionConflict(error) {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const message = serverMessageOf(error);
  if (/latest cash count/i.test(message)) return 'notLatest';
  if (/already been adjusted/i.test(message)) return 'alreadyAdjusted';
  if (/already been reversed/i.test(message)) return 'alreadyReversed';
  if (/idempotency key/i.test(message)) return 'keyReuse';
  return 'stale';
}

const BADGE = { neutral: 'default', success: 'success', warning: 'warning', danger: 'danger' };

/** A store's last count for its row, in the words of the homes. A difference that an adjustment closed names the adjustment. */
export function siteCount(site, lang) {
  const { state, tone, pill, hasAlert } = describeCashCountStatus({ ...site, treasury: { calculated_balance: site.balance } }, lang);
  const count = site.latest_count;
  if (state === 'none') return { state, label: pill, badge: 'default', wrong: false, at: null, counted: null };
  const movedOn = state === 'stale';
  return {
    state,
    // Money that came or went after the count is no difference in the till, so this column does not show it as one.
    label: movedOn && !hasAlert ? CORRECTION_COPY[lang].matchedThen : pill,
    closedBy: hasAlert ? null : count.adjustment_reference,
    badge: movedOn && !hasAlert ? 'success' : BADGE[tone],
    wrong: hasAlert,
    at: count.counted_at,
    // After a withdrawal that used the count, what must be left of it; a count that the till has moved on from stays as counted.
    counted: movedOn ? count.actual_amount : site.cash_count_status.counted_balance ?? count.actual_amount,
    // The balance beside it has moved on, so the count stands with the one it was compared with.
    expected: movedOn ? count.calculated_amount : null,
  };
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

/**
 * The store row's reverse target for the latest count's active variance adjustment, whatever day
 * it was posted. The adjustment moves only the store treasury.
 */
export function adjustmentReversalTarget(site) {
  const adjustment = site?.latest_count?.adjustment;
  if (!adjustment?.movement_id) return null;
  return reversalTarget({
    ...adjustment,
    type: 'treasury_variance_adjustment',
    signed_amount: adjustment.variance_amount,
    note: adjustment.reason,
    store: { id: site.store.id, name: site.store.name },
  }, 'store');
}

/** A reversal row's note names the reversed reference in the viewer's language. */
export function movementNote(movement, english) {
  const reversed = movement.reverses_reference ?? (movement.type === 'movement_reversal' ? movement.original_reference : null);
  if (!reversed) return movement.note || '—';
  return `${english ? 'Reverses' : 'عكس'} ${reversed}${movement.note ? `: ${isolateText(movement.note)}` : ''}`;
}
