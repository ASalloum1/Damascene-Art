// Coupon form rules and copy shared by the admin and online-manager coupon
// screens (#59: both roles hold the same coupon rights).
import { isMoneyAmount } from './moneyAmount.mjs';
import { holdsWords } from './searchText.mjs';
import { formatCurrency } from './staffCurrency.mjs';

const CODE_PATTERN = /^[A-Z0-9_-]{3,20}$/;

const COPY = {
  ar: {
    title: 'الكوبونات',
    columns: { code: 'الرمز', name: 'الاسم', value: 'الخصم', audience: 'لمن', uses: 'مرات الاستعمال', discount: 'مجموع ما خصمه', state: 'الحالة', actions: 'الإجراءات' },
    search: 'ابحث بالرمز أو الاسم أو العميل',
    noMatch: 'لا يوجد كوبون يطابق البحث.',
    add: 'إضافة كوبون جديد',
    loadFailed: 'تعذّر تحميل الكوبونات',
    emptyTitle: 'لا توجد كوبونات حالياً.',
    emptyHint: 'أضف كوبوناً للبدء.',
    typeOptions: { percentage: 'نسبة مئوية (%)', fixed: 'قيمة ثابتة ($)' },
    allCustomers: 'كل العملاء',
    active: 'نشط',
    inactive: 'معطّل',
    edit: 'تعديل',
    delete: 'حذف',
    copyCode: 'نسخ الرمز',
    copyCodeOf: (code) => `نسخ الرمز ${code}`,
    copied: (code) => `نُسخ الرمز ${code}`,
    copyFailed: (code) => `تعذّر النسخ. الرمز: ${code}`,
    actionsOf: (code) => `إجراءات ${code}`,
    addTitle: 'إضافة كوبون جديد',
    editTitle: 'تعديل الكوبون',
    cancel: 'إلغاء',
    close: 'إغلاق',
    create: 'إضافة الكوبون',
    save: 'حفظ التعديلات',
    nameLabel: 'اسم الكوبون',
    namePlaceholder: 'مثال: خصم العيد',
    codeLabel: 'رمز الكوبون',
    codeHint: 'أحرف إنجليزية وأرقام و(_) و(-)، من 3 إلى 20',
    typeLabel: 'نوع الخصم',
    valueLabel: 'قيمة الخصم',
    valueHint: { percentage: 'نسبة من 1 إلى 100', fixed: 'مبلغ بالدولار' },
    audienceLabel: 'نوع الجمهور',
    audienceLocked: 'لا يتغيّر الجمهور بعد الإنشاء.',
    customerLabel: 'العميل',
    customersLoading: 'جارٍ تحميل العملاء…',
    customersFailed: 'تعذّر تحميل قائمة العملاء',
    activeLabel: 'نشط',
    errors: {
      nameRequired: 'اسم الكوبون مطلوب',
      codeRequired: 'رمز الكوبون مطلوب',
      codeFormat: 'استعمل أحرفاً إنجليزية كبيرة وأرقاماً والشرطة السفلية (_) والشرطة (-)، من 3 إلى 20 حرفاً',
      codeTaken: 'هذا الرمز مستخدم لكوبون آخر',
      valueRequired: 'القيمة مطلوبة ويجب أن تكون رقماً',
      valuePositive: 'أدخل قيمة أكبر من صفر، بمنزلتين عشريتين كحد أقصى',
      percentageRange: 'أدخل نسبة من 1 إلى 100',
      customerRequired: 'اختر العميل الذي يحصل على الكوبون',
      form: 'تعذّر حفظ الكوبون. راجع الحقول ثم أعد المحاولة.',
    },
    created: (code) => `تمت إضافة الكوبون ${code}`,
    updated: (code) => `تم تحديث الكوبون ${code}`,
    deleted: (code) => `تم حذف الكوبون ${code}`,
    toggleFailed: 'تعذّر تحديث حالة الكوبون.',
    deleteFailed: 'تعذّر حذف الكوبون.',
    deleteTitle: 'حذف الكوبون',
    filterLabel: 'عرض الكوبونات',
    filters: { all: 'الكل', public: 'عامة', vip: 'VIP' },
    editCoupon: (code) => `تعديل ${code}`,
    statusSwitch: (code) => `الكوبون ${code} نشط`,
    audienceHelp: { public: 'لكل من يعرف الرمز، على الموقع وفي الفروع.', vip: 'لعميل واحد تختاره، على الموقع فقط.' },
    customerChoose: 'اختر العميل',
    customerSearch: 'ابحث بالاسم أو البريد',
    customerNoMatch: 'لا يوجد عميل بهذا الاسم أو البريد.',
    customerNone: 'لا يوجد عملاء نشطون بعد.',
    keepCoupon: 'إبقاء الكوبون',
    deleteQuestion: (code) => `سيُحذف الكوبون ${code} نهائياً، ولن يستطيع العملاء استعماله بعدها.`,
    filterEmpty: { public: 'لا توجد كوبونات عامة بعد.', vip: 'لا توجد كوبونات VIP بعد.' },
  },
  en: {
    title: 'Coupons',
    columns: { code: 'Code', name: 'Name', value: 'Discount', audience: 'For', uses: 'Times used', discount: 'Total taken off', state: 'State', actions: 'Actions' },
    search: 'Search by code, name or customer',
    noMatch: 'No coupon matches the search.',
    add: 'Add coupon',
    loadFailed: 'Could not load the coupons',
    emptyTitle: 'No coupons available.',
    emptyHint: 'Add a coupon to get started.',
    typeOptions: { percentage: 'Percentage (%)', fixed: 'Fixed ($)' },
    allCustomers: 'All customers',
    active: 'Active',
    inactive: 'Disabled',
    edit: 'Edit',
    delete: 'Delete',
    copyCode: 'Copy the code',
    copyCodeOf: (code) => `Copy the code ${code}`,
    copied: (code) => `Code ${code} copied`,
    copyFailed: (code) => `Could not copy. The code: ${code}`,
    actionsOf: (code) => `Actions for ${code}`,
    addTitle: 'Add coupon',
    editTitle: 'Edit coupon',
    cancel: 'Cancel',
    close: 'Close',
    create: 'Add coupon',
    save: 'Save changes',
    nameLabel: 'Coupon name',
    namePlaceholder: 'Example: Eid discount',
    codeLabel: 'Code',
    codeHint: '3 to 20 English letters, digits, _ or -',
    typeLabel: 'Discount type',
    valueLabel: 'Value',
    valueHint: { percentage: 'A percentage from 1 to 100', fixed: 'An amount in dollars' },
    audienceLabel: 'Audience',
    audienceLocked: 'The audience cannot change after creation.',
    customerLabel: 'Customer',
    customersLoading: 'Loading customers…',
    customersFailed: 'Could not load the customer list',
    activeLabel: 'Active',
    errors: {
      nameRequired: 'The coupon name is required',
      codeRequired: 'The coupon code is required',
      codeFormat: 'Use capital English letters, digits, _ or - (3 to 20 characters)',
      codeTaken: 'Another coupon already uses this code',
      valueRequired: 'Enter the discount as a number',
      valuePositive: 'Enter more than zero, with up to two decimal places',
      percentageRange: 'Enter a percentage from 1 to 100',
      customerRequired: 'Choose the customer who gets this coupon',
      form: 'Could not save the coupon. Check the fields and try again.',
    },
    created: (code) => `Coupon ${code} added`,
    updated: (code) => `Coupon ${code} updated`,
    deleted: (code) => `Coupon ${code} deleted`,
    toggleFailed: 'Could not update the coupon status.',
    deleteFailed: 'Could not delete the coupon.',
    deleteTitle: 'Delete coupon',
    filterLabel: 'Show coupons',
    filters: { all: 'All', public: 'Public', vip: 'VIP' },
    editCoupon: (code) => `Edit ${code}`,
    statusSwitch: (code) => `Coupon ${code} active`,
    audienceHelp: { public: 'For everyone who knows the code, online and in the branches.', vip: 'For the one customer you choose, online only.' },
    customerChoose: 'Choose the customer',
    customerSearch: 'Search by name or email',
    customerNoMatch: 'No customer matches that name or email.',
    customerNone: 'There are no active customers yet.',
    keepCoupon: 'Keep coupon',
    deleteQuestion: (code) => `Coupon ${code} is deleted for good, and customers can no longer use it.`,
    filterEmpty: { public: 'No public coupons yet.', vip: 'No VIP coupons yet.' },
  },
};

export function couponCopy(english) {
  return english ? COPY.en : COPY.ar;
}

export const EMPTY_COUPON_FORM = Object.freeze({
  name: '',
  code: '',
  type: 'percentage',
  value: '10',
  audience: 'public',
  customerId: '',
  isActive: true,
});

/** The row key for a coupon: public and VIP coupons have separate id sequences. */
export function couponKey(coupon) {
  return `${coupon.audience}-${coupon.id}`;
}

export function couponFormFromCoupon(coupon) {
  return {
    name: coupon.name ?? '',
    code: coupon.code ?? '',
    type: coupon.type === 'fixed' ? 'fixed' : 'percentage',
    value: String(coupon.value ?? ''),
    audience: coupon.audience === 'vip' ? 'vip' : 'public',
    customerId: coupon.customer_ids?.[0] ? String(coupon.customer_ids[0]) : '',
    isActive: Boolean(coupon.is_active),
  };
}

export function normalizeCouponCode(code) {
  return String(code ?? '').trim().toUpperCase();
}

/** Field errors for a coupon form; an empty object means it can be sent. */
export function validateCouponForm(form, copy) {
  const errors = {};
  if (!form.name.trim()) errors.name = copy.errors.nameRequired;

  const code = normalizeCouponCode(form.code);
  if (!code) errors.code = copy.errors.codeRequired;
  else if (!CODE_PATTERN.test(code)) errors.code = copy.errors.codeFormat;

  const value = Number(form.value);
  if (String(form.value).trim() === '' || Number.isNaN(value)) errors.value = copy.errors.valueRequired;
  else if (form.type === 'percentage' && (value < 1 || value > 100)) errors.value = copy.errors.percentageRange;
  else if (!isMoneyAmount(form.value)) errors.value = copy.errors.valuePositive;

  if (form.audience === 'vip' && !form.customerId) errors.customerId = copy.errors.customerRequired;
  return errors;
}

/** Request body for POST (creating) or PUT (editing) a coupon. */
export function couponPayload(form, { editing = false } = {}) {
  const body = {
    name: form.name.trim(),
    code: normalizeCouponCode(form.code),
    type: form.type,
    value: Number(form.value),
    is_active: form.isActive,
  };
  if (!editing) body.audience = form.audience;
  if (form.audience === 'vip') body.customer_ids = [Number(form.customerId)];
  return body;
}

const SERVER_FIELDS = { code: 'code', value: 'value', name: 'name', customer_ids: 'customerId', 'customer_ids.0': 'customerId' };

/** Maps a failed save to the form: field errors for a 422, otherwise one form message. */
export function couponSaveErrors(error, copy) {
  const serverErrors = error?.status === 422 ? error.body?.errors : null;
  if (!serverErrors || typeof serverErrors !== 'object') return { form: copy.errors.form, fields: {} };

  const fields = {};
  for (const key of Object.keys(serverErrors)) {
    const field = SERVER_FIELDS[key];
    if (!field || fields[field]) continue;
    if (field === 'code') fields.code = copy.errors.codeTaken;
    else if (field === 'value') fields.value = copy.errors.valueRequired;
    else if (field === 'customerId') fields.customerId = copy.errors.customerRequired;
    else fields.name = copy.errors.nameRequired;
  }
  return Object.keys(fields).length > 0 ? { form: '', fields } : { form: copy.errors.form, fields: {} };
}

/**
 * Those in force first, then the newest. A coupon switched on or off keeps its place until the page is opened again.
 *
 * @param {Array<object>} coupons — from the server
 * @param {Array<object>|null} before — the rows as they stand now
 */
export function couponRows(coupons, before) {
  const places = new Map(before?.map((coupon) => [coupon.id, coupon.leads]));
  return coupons
    .map((coupon) => {
      const id = couponKey(coupon);
      return { ...coupon, resourceId: coupon.id, id, leads: places.get(id) ?? Boolean(coupon.is_active) };
    })
    .sort((a, b) => Number(b.leads) - Number(a.leads) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')) || b.resourceId - a.resourceId);
}

/** Whether the typed words are in the coupon's code, name or customer. */
export function matchesCoupon(coupon, typed) {
  return !typed.trim() || holdsWords([coupon.code, coupon.name, ...(coupon.customers ?? []).map((customer) => customer.name)], typed);
}

/** Discount as shown in the table: 10%, or a staff amount such as $5 or $1,250.50. */
export function formatCouponValue(coupon) {
  if (coupon.type !== 'percentage') return formatCurrency(coupon.value);
  const value = Number(coupon.value);
  return `${Number.isInteger(value) ? value : value.toFixed(2)}%`;
}
