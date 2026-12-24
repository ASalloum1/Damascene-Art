// One label map for treasury movement types, shared by the Admin treasury pages, the daily
// workbench and the store-manager financial report. Management labels follow the approved
// prototype (prototype/treasury-withdrawal @ a4e996fd, ADMIN_MOVEMENT_META) with the funding
// name the owner chose on 2026-12-06 ("تغذية من خزينة الإدارة", amending #99).

/** Management treasury operations, with the pill tone the prototype gives each one. */
export const MANAGEMENT_MOVEMENT_META = Object.freeze({
  treasury_withdrawal: { ar: 'سحب إلى خزينة الإدارة', en: 'Withdrawal to Management Treasury', tone: 'gold' },
  site_cash_funding: { ar: 'تغذية من خزينة الإدارة', en: 'Funding from Management Treasury', tone: 'info' },
  treasury_variance_adjustment: { ar: 'تسوية فرق جرد', en: 'Treasury Variance Adjustment', tone: 'warning' },
  movement_reversal: { ar: 'عكس حركة', en: 'Movement Reversal', tone: 'danger' },
  management_treasury_spending: { ar: 'صرف من خزينة الإدارة', en: 'Management Disbursement', tone: 'warning' },
  management_treasury_deposit: { ar: 'إيداع نقدي مباشر', en: 'Direct Cash Deposit', tone: 'success' },
});

// Ledger rows name a reversal leg by its movement type; the API's movement lists use movement_reversal.
const TYPE_ALIASES = Object.freeze({
  treasury_movement_reversal: 'movement_reversal',
  management_treasury_movement_reversal: 'movement_reversal',
  management_treasury_receipt: 'treasury_withdrawal',
  management_treasury_site_funding: 'site_cash_funding',
});

/** Site cash movements that are not management operations (same wording as the workbench API). */
const SITE_MOVEMENT_LABELS = Object.freeze({
  pos_return_refund: { ar: 'ردّ بيع الفرع', en: 'In-store sale refund' },
  pos_sale: { ar: 'فاتورة بيع حضوري مؤكدة', en: 'Confirmed in-store POS invoice' },
  store_expense: { ar: 'مصروف تشغيلي للمتجر', en: 'Store operating expense' },
  store_expense_reversal: { ar: 'عكس مصروف المتجر', en: 'Store expense reversal' },
  vendor_invoice_payment: { ar: 'دفعة فاتورة مورّد', en: 'Vendor invoice payment' },
  customer_return_refund: { ar: 'دفع مرتجع طلب أونلاين', en: 'Online order return refund' },
  branch_settlement_sent: { ar: 'دفعة تسديد مرسلة لفرع', en: 'Settlement dispatched to branch' },
  branch_settlement_receipt: { ar: 'استلام دفعة تسديد من المتجر الإلكتروني', en: 'Settlement payment received from Online Store' },
  opening_cash: { ar: 'رصيد نقدي افتتاحي مسجّل', en: 'Recorded opening cash entry' },
});

const SOURCE_LABELS = Object.freeze({
  in_store_sale_return: { ar: 'إرجاع بيع الفرع', en: 'In-store sale return' },
  in_store_sale: { ar: 'بيع حضوري', en: 'In-store sale' },
  store_expense: { ar: 'مصروف المتجر', en: 'Store expense' },
  vendor_invoice_payment: { ar: 'فاتورة مورّد', en: 'Vendor invoice' },
  customer_return: { ar: 'مرتجع عميل', en: 'Customer return' },
  customer_return_visit: { ar: 'مرتجع عميل', en: 'Customer return' },
  branch_settlement: { ar: 'تسديد مستحقات فرع', en: 'Branch settlement' },
  branch_settlement_event: { ar: 'تسديد مستحقات فرع', en: 'Branch settlement' },
  treasury_withdrawal: { ar: 'خزينة الإدارة', en: 'Management treasury' },
  site_cash_funding: { ar: 'خزينة الإدارة', en: 'Management treasury' },
  treasury_variance_adjustment: { ar: 'خزينة الإدارة', en: 'Management treasury' },
  treasury_movement_reversal: { ar: 'خزينة الإدارة', en: 'Management treasury' },
  management_treasury_spending: { ar: 'خزينة الإدارة', en: 'Management treasury' },
  management_treasury_deposit: { ar: 'خزينة الإدارة', en: 'Management treasury' },
});

function pick(entry, lang) {
  return entry ? (lang === 'en' ? entry.en : entry.ar) : null;
}

/** The management operation meta for a type or movement-type alias, or null for site movements. */
export function managementMovementMeta(type) {
  return MANAGEMENT_MOVEMENT_META[TYPE_ALIASES[type] ?? type] ?? null;
}

/** A readable label for any treasury movement type; unknown types fall back to the raw key. */
export function treasuryMovementLabel(type, lang) {
  return pick(managementMovementMeta(type) ?? SITE_MOVEMENT_LABELS[type], lang) ?? type;
}

/** A readable label for a movement's source record type; unknown types fall back to the raw key. */
export function treasurySourceLabel(sourceType, lang) {
  return pick(SOURCE_LABELS[sourceType], lang) ?? sourceType ?? '—';
}

/** The localized direction of a signed movement. */
export function treasuryDirectionLabel(direction, lang) {
  if (direction === 'incoming') return lang === 'en' ? 'Incoming' : 'داخل';
  return lang === 'en' ? 'Outgoing' : 'خارج';
}
