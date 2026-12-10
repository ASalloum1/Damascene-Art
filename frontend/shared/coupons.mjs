// Coupon form rules and copy shared by the admin and online-manager coupon
// screens (#59: both roles hold the same coupon rights).

const CODE_PATTERN = /^[A-Z0-9_-]{3,20}$/;

const COPY = {
  ar: {
    title: 'الكوبونات',
    subtitle: 'أنشئ وأدر كوبونات الخصم الثابتة أو النسبية، عامة لجميع العملاء أو خاصة بعميل VIP واحد.',
    refresh: 'تحديث',
    add: 'إضافة كوبون جديد',
    loadFailed: 'تعذّر تحميل الكوبونات. حاول مجدداً.',
    retry: 'إعادة المحاولة',
    emptyTitle: 'لا توجد كوبونات حالياً.',
    emptyHint: 'أضف كوبوناً للبدء.',
    columns: { name: 'اسم الكوبون', code: 'الرمز', type: 'النوع', value: 'الخصم', audience: 'العملاء', status: 'الحالة', actions: 'الإجراءات' },
    types: { percentage: 'نسبة مئوية', fixed: 'قيمة ثابتة' },
    typeOptions: { percentage: 'نسبة مئوية (%)', fixed: 'قيمة ثابتة ($)' },
    allCustomers: 'كل العملاء',
    vipCustomer: (name) => `VIP: ${name}`,
    active: 'فعّال',
    inactive: 'متوقف',
    options: 'خيارات',
    edit: 'تعديل',
    activate: 'تفعيل',
    deactivate: 'إيقاف',
    delete: 'حذف',
    addTitle: 'إضافة كوبون جديد',
    editTitle: 'تعديل الكوبون',
    cancel: 'إلغاء',
    close: 'إغلاق',
    create: 'إنشاء الكوبون',
    save: 'حفظ التعديلات',
    nameLabel: 'اسم الكوبون',
    namePlaceholder: 'مثال: خصم العيد',
    codeLabel: 'رمز الكوبون',
    codeHint: 'أحرف إنجليزية كبيرة وأرقام فقط (3 إلى 20 حرفاً)',
    typeLabel: 'نوع الخصم',
    valueLabel: 'قيمة الخصم',
    valueHint: { percentage: 'نسبة من 1 إلى 100', fixed: 'مبلغ بالدولار' },
    audienceLabel: 'نوع الجمهور',
    audienceOptions: { public: 'عام: لجميع العملاء', vip: 'خاص: عميل VIP واحد' },
    audienceLocked: 'لا يتغيّر الجمهور بعد الإنشاء.',
    customerLabel: 'العميل',
    customerPlaceholder: 'اختر العميل',
    customersLoading: 'جارٍ تحميل العملاء…',
    customersFailed: 'تعذّر تحميل قائمة العملاء.',
    activeLabel: 'فعّال',
    errors: {
      nameRequired: 'اسم الكوبون مطلوب',
      codeRequired: 'رمز الكوبون مطلوب',
      codeFormat: 'استعمل أحرفاً إنجليزية كبيرة وأرقاماً فقط (3 إلى 20 حرفاً)',
      codeTaken: 'هذا الرمز مستخدم لكوبون آخر',
      valueRequired: 'القيمة مطلوبة ويجب أن تكون رقماً',
      valuePositive: 'يجب أن تكون القيمة أكبر من صفر',
      percentageMax: 'النسبة المئوية لا تتجاوز 100٪',
      customerRequired: 'اختر العميل الذي يحصل على الكوبون',
      form: 'تعذّر حفظ الكوبون. راجع الحقول ثم أعد المحاولة.',
    },
    created: (code) => `تم إنشاء الكوبون ${code}`,
    updated: (code) => `تم تحديث الكوبون ${code}`,
    deleted: (code) => `تم حذف الكوبون ${code}`,
    toggleFailed: 'تعذّر تحديث حالة الكوبون.',
    deleteFailed: 'تعذّر حذف الكوبون.',
    deleteTitle: 'حذف الكوبون',
    deleteMessage: (code) => `سيُحذف الكوبون ${code} نهائياً، ولن يستطيع العملاء استعماله.`,
    // PROTOTYPE (#96): copy for variants B and C.
    filterLabel: 'عرض الكوبونات',
    filters: { all: 'الكل', public: 'عامة', vip: 'VIP' },
    typeShort: { percentage: 'نسبة', fixed: 'مبلغ ثابت' },
    editCoupon: (code) => `تعديل ${code}`,
    deleteCoupon: (code) => `حذف ${code}`,
    statusSwitch: (code) => `الكوبون ${code} فعّال`,
    audienceHelp: { public: 'يستعمله أي عميل يعرف الرمز.', vip: 'خاص بعميل واحد تختاره.' },
    customerSearch: 'ابحث بالاسم أو البريد',
    customerNoMatch: 'لا يوجد عميل بهذا الاسم أو البريد.',
    customerNone: 'لا يوجد عملاء نشطون بعد.',
    changeCustomer: 'تغيير العميل',
    sections: { public: 'كوبونات عامة', vip: 'كوبونات VIP' },
    sectionEmpty: 'لا توجد كوبونات هنا بعد.',
    editorEmptyTitle: 'اختر كوبوناً',
    editorEmptyHint: 'اختر كوبوناً من القائمة لتعديله، أو أنشئ كوبوناً جديداً.',
    backToList: 'رجوع إلى الكوبونات',
    keepCoupon: 'إبقاء الكوبون',
    deleteInline: (code) => `حذف الكوبون ${code} نهائياً؟`,
    deleteInlineHint: 'لن يستطيع العملاء استعماله بعد الحذف.',
    filterEmpty: { public: 'لا توجد كوبونات عامة بعد.', vip: 'لا توجد كوبونات VIP بعد.' },
    filterEmptyHint: 'اعرض كل الكوبونات، أو أضف كوبوناً جديداً.',
    filterShowAll: 'عرض كل الكوبونات',
  },
  en: {
    title: 'Coupons',
    subtitle: 'Create and manage fixed or percentage discount coupons, public for every customer or private to one VIP customer.',
    refresh: 'Refresh',
    add: 'Add coupon',
    loadFailed: 'Could not load coupons. Try again.',
    retry: 'Try again',
    emptyTitle: 'No coupons available.',
    emptyHint: 'Add a coupon to get started.',
    columns: { name: 'Name', code: 'Code', type: 'Type', value: 'Discount', audience: 'Customers', status: 'Status', actions: 'Actions' },
    types: { percentage: 'Percentage', fixed: 'Fixed' },
    typeOptions: { percentage: 'Percentage (%)', fixed: 'Fixed ($)' },
    allCustomers: 'All customers',
    vipCustomer: (name) => `VIP: ${name}`,
    active: 'Active',
    inactive: 'Inactive',
    options: 'Options',
    edit: 'Edit',
    activate: 'Activate',
    deactivate: 'Deactivate',
    delete: 'Delete',
    addTitle: 'Add coupon',
    editTitle: 'Edit coupon',
    cancel: 'Cancel',
    close: 'Close',
    create: 'Create coupon',
    save: 'Save changes',
    nameLabel: 'Coupon name',
    namePlaceholder: 'Example: Eid discount',
    codeLabel: 'Code',
    codeHint: 'Capital English letters and digits only (3 to 20 characters)',
    typeLabel: 'Discount type',
    valueLabel: 'Value',
    valueHint: { percentage: 'A percentage from 1 to 100', fixed: 'An amount in dollars' },
    audienceLabel: 'Audience',
    audienceOptions: { public: 'Public: every customer', vip: 'Private: one VIP customer' },
    audienceLocked: 'The audience cannot change after creation.',
    customerLabel: 'Customer',
    customerPlaceholder: 'Choose the customer',
    customersLoading: 'Loading customers…',
    customersFailed: 'Could not load the customer list.',
    activeLabel: 'Active',
    errors: {
      nameRequired: 'The coupon name is required',
      codeRequired: 'The coupon code is required',
      codeFormat: 'Use capital English letters and digits only (3 to 20 characters)',
      codeTaken: 'Another coupon already uses this code',
      valueRequired: 'Enter the discount as a number',
      valuePositive: 'The discount must be greater than zero',
      percentageMax: 'A percentage cannot exceed 100%',
      customerRequired: 'Choose the customer who gets this coupon',
      form: 'Could not save the coupon. Check the fields and try again.',
    },
    created: (code) => `Coupon ${code} created`,
    updated: (code) => `Coupon ${code} updated`,
    deleted: (code) => `Coupon ${code} deleted`,
    toggleFailed: 'Could not update the coupon status.',
    deleteFailed: 'Could not delete the coupon.',
    deleteTitle: 'Delete coupon',
    deleteMessage: (code) => `Coupon ${code} will be deleted for good, and customers can no longer use it.`,
    // PROTOTYPE (#96): copy for variants B and C.
    filterLabel: 'Show coupons',
    filters: { all: 'All', public: 'Public', vip: 'VIP' },
    typeShort: { percentage: 'Percent', fixed: 'Fixed amount' },
    editCoupon: (code) => `Edit ${code}`,
    deleteCoupon: (code) => `Delete ${code}`,
    statusSwitch: (code) => `Coupon ${code} active`,
    audienceHelp: { public: 'Any customer who knows the code can use it.', vip: 'Only the one customer you choose.' },
    customerSearch: 'Search by name or email',
    customerNoMatch: 'No customer matches that name or email.',
    customerNone: 'There are no active customers yet.',
    changeCustomer: 'Change customer',
    sections: { public: 'Public coupons', vip: 'VIP coupons' },
    sectionEmpty: 'No coupons here yet.',
    editorEmptyTitle: 'Choose a coupon',
    editorEmptyHint: 'Choose a coupon from the list to edit it, or create a new one.',
    backToList: 'Back to coupons',
    keepCoupon: 'Keep coupon',
    deleteInline: (code) => `Delete coupon ${code} for good?`,
    deleteInlineHint: 'Customers can no longer use it once it is deleted.',
    filterEmpty: { public: 'No public coupons yet.', vip: 'No VIP coupons yet.' },
    filterEmptyHint: 'Show every coupon, or add a new one.',
    filterShowAll: 'Show all coupons',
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
  else if (value <= 0) errors.value = copy.errors.valuePositive;
  else if (form.type === 'percentage' && value > 100) errors.value = copy.errors.percentageMax;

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
    else if (field === 'value') fields.value = copy.errors.valuePositive;
    else if (field === 'customerId') fields.customerId = copy.errors.customerRequired;
    else fields.name = copy.errors.nameRequired;
  }
  return Object.keys(fields).length > 0 ? { form: '', fields } : { form: copy.errors.form, fields: {} };
}

/** Discount as shown in the table: 10% or 5 $ (Latin digits, as both panels show prices). */
export function formatCouponValue(coupon) {
  const value = Number(coupon.value);
  const amount = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return coupon.type === 'percentage' ? `${amount}%` : `${amount} $`;
}
