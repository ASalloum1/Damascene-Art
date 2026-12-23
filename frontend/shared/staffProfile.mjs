// Shared logic for the staff "الملف الشخصي" pages (Admin panel, branch and
// online manager). Each app keeps its own layout and UI components; the copy,
// the form <-> API mapping and the server-error reading live here once.
// Every string uses 0-9 digits in both languages (#57).

const AR = {
  pageTitle: 'الملف الشخصي',
  loading: 'جاري تحميل الملف الشخصي…',
  loadFailed: 'تعذّر تحميل الملف الشخصي.',
  retry: 'إعادة المحاولة',
  personalTitle: 'المعلومات الشخصية',
  firstName: 'الاسم الأول',
  lastName: 'الاسم الأخير',
  email: 'البريد الإلكتروني',
  phone: 'رقم الهاتف',
  address: 'العنوان',
  store: 'المتجر',
  role: 'الدور',
  save: 'حفظ التغييرات',
  saving: 'جاري الحفظ…',
  saved: 'تم حفظ المعلومات الشخصية',
  saveFailed: 'تعذّر حفظ المعلومات الشخصية، حاول مرة أخرى',
  avatarLabel: 'صورة الملف الشخصي',
  avatarUnavailable: 'رفع الصور الشخصية غير متاح حالياً.',
  avatarButton: 'تغيير الصورة',
  passwordTitle: 'تغيير كلمة المرور',
  currentPassword: 'كلمة المرور الحالية',
  newPassword: 'كلمة المرور الجديدة',
  confirmPassword: 'تأكيد كلمة المرور',
  updatePassword: 'تحديث كلمة المرور',
  updatingPassword: 'جاري التحديث…',
  passwordChanged: 'تم تحديث كلمة المرور. سجّل الدخول من جديد.',
  passwordMissing: 'يرجى ملء جميع حقول كلمة المرور',
  passwordShort: 'كلمة المرور الجديدة 8 أحرف على الأقل',
  passwordMismatch: 'كلمة المرور الجديدة وتأكيدها غير متطابقتين',
  currentPasswordWrong: 'كلمة المرور الحالية غير صحيحة',
  passwordFailed: 'تعذّر تحديث كلمة المرور، حاول مرة أخرى',
  show: 'إظهار',
  hide: 'إخفاء',
  required: 'هذا الحقل مطلوب',
  invalidEmail: 'أدخل بريداً إلكترونياً صالحاً',
  emailTaken: 'هذا البريد مستخدم لحساب آخر',
  invalidValue: 'قيمة غير صالحة',
  strength: ['', 'ضعيفة', 'متوسطة', 'جيدة', 'قوية'],
  memberSince: (date) => `منذ ${date}`,
  joined: 'تاريخ الانضمام',
  roles: {
    admin: 'مدير المتاجر',
    'store-manager': 'مدير متجر',
    'online-manager': 'مدير متجر إلكتروني',
  },
};

const EN = {
  pageTitle: 'Profile',
  loading: 'Loading your profile…',
  loadFailed: 'Your profile could not be loaded.',
  retry: 'Try again',
  personalTitle: 'Personal information',
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email address',
  phone: 'Phone number',
  address: 'Address',
  store: 'Store',
  role: 'Role',
  save: 'Save changes',
  saving: 'Saving…',
  saved: 'Your personal information was saved',
  saveFailed: 'Your personal information could not be saved. Try again.',
  avatarLabel: 'Profile picture',
  avatarUnavailable: 'Profile photo uploads are not available yet.',
  avatarButton: 'Change photo',
  passwordTitle: 'Change password',
  currentPassword: 'Current password',
  newPassword: 'New password',
  confirmPassword: 'Confirm new password',
  updatePassword: 'Update password',
  updatingPassword: 'Updating…',
  passwordChanged: 'Your password was updated. Sign in again.',
  passwordMissing: 'Fill in every password field',
  passwordShort: 'The new password needs at least 8 characters',
  passwordMismatch: 'The new password and its confirmation do not match',
  currentPasswordWrong: 'The current password is incorrect',
  passwordFailed: 'Your password could not be updated. Try again.',
  show: 'Show',
  hide: 'Hide',
  required: 'This field is required',
  invalidEmail: 'Enter a valid email address',
  emailTaken: 'This email belongs to another account',
  invalidValue: 'Invalid value',
  strength: ['', 'Weak', 'Fair', 'Good', 'Strong'],
  memberSince: (date) => `Since ${date}`,
  joined: 'Joined',
  roles: {
    admin: 'Stores Manager',
    'store-manager': 'Store Manager',
    'online-manager': 'Online Manager',
  },
};

export function staffProfileCopy(english) {
  return english ? EN : AR;
}

export const EMPTY_PROFILE_FORM = Object.freeze({ firstName: '', lastName: '', email: '', phone: '', address: '' });
export const EMPTY_PASSWORD_FORM = Object.freeze({ current: '', newPass: '', confirm: '' });

export function profileFormFromProfile(profile) {
  return {
    firstName: profile?.first_name ?? '',
    lastName: profile?.last_name ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    address: profile?.address ?? '',
  };
}

export function profilePayload(form) {
  return {
    first_name: form.firstName.trim(),
    last_name: form.lastName.trim(),
    email: form.email.trim(),
    phone: form.phone.trim() || null,
    address: form.address.trim() || null,
  };
}

export function passwordPayload(form) {
  return {
    current_password: form.current,
    password: form.newPass,
    password_confirmation: form.confirm,
  };
}

/** Client-side checks the server repeats; returns a message or null. */
export function passwordFormError(form, copy) {
  if (!form.current || !form.newPass || !form.confirm) return copy.passwordMissing;
  if (form.newPass.length < 8) return copy.passwordShort;
  if (form.newPass !== form.confirm) return copy.passwordMismatch;
  return null;
}

/** Field errors for the personal form before it is sent. */
export function profileFormErrors(form, copy) {
  const errors = {};
  if (!form.firstName.trim()) errors.firstName = copy.required;
  if (!form.lastName.trim()) errors.lastName = copy.required;
  if (!form.email.trim()) errors.email = copy.required;
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = copy.invalidEmail;
  return errors;
}

const PROFILE_FIELDS = { first_name: 'firstName', last_name: 'lastName', email: 'email', phone: 'phone', address: 'address' };

/**
 * Reads a failed profile save. The server answers in English, so the page
 * shows its own text per field and keeps the server message for logs.
 */
export function profileSaveErrors(error, copy) {
  const serverErrors = error?.status === 422 ? error?.body?.errors : null;
  if (!serverErrors || typeof serverErrors !== 'object') return { message: copy.saveFailed, fields: {} };
  const fields = {};
  for (const [key, messages] of Object.entries(serverErrors)) {
    const field = PROFILE_FIELDS[key];
    if (!field) continue;
    const text = Array.isArray(messages) ? messages.join(' ') : String(messages ?? '');
    fields[field] = field === 'email' && /taken/i.test(text) ? copy.emailTaken
      : field === 'email' ? copy.invalidEmail
        : copy.invalidValue;
  }
  return { message: copy.saveFailed, fields };
}

/**
 * Reads a failed password change: a 422 without field errors is the
 * backend's "current password is incorrect".
 */
export function passwordChangeError(error, copy) {
  if (error?.status !== 422) return copy.passwordFailed;
  const errors = error?.body?.errors;
  if (errors && typeof errors === 'object' && Object.keys(errors).length > 0) {
    if (errors.current_password) return copy.currentPasswordWrong;
    if (errors.password) {
      const text = [].concat(errors.password).join(' ');
      return /confirm/i.test(text) ? copy.passwordMismatch : copy.passwordShort;
    }
    return copy.passwordFailed;
  }
  return copy.currentPasswordWrong;
}

export function passwordStrength(password) {
  if (!password || password.length < 6) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

export function profileDisplayName(profile) {
  const name = profile?.full_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
  return name.trim();
}

export function profileInitials(profile) {
  const parts = [profile?.first_name, profile?.last_name].map((part) => String(part ?? '').trim()).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

/** PROTOTYPE (#96, header variants B and C): "كانون الأول 2026" / "December 2026", or null. */
export function profileJoinedMonth(registeredAt, english) {
  if (!registeredAt) return null;
  const date = new Date(registeredAt);
  if (Number.isNaN(date.getTime())) return null;
  const locale = english ? 'en-GB' : 'ar-SY-u-nu-latn';
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
}

/** "منذ كانون الأول 2026" / "Since December 2026", or null without a date. */
export function profileMemberSince(registeredAt, english) {
  if (!registeredAt) return null;
  const date = new Date(registeredAt);
  if (Number.isNaN(date.getTime())) return null;
  const locale = english ? 'en-GB' : 'ar-SY-u-nu-latn';
  const copy = staffProfileCopy(english);
  return copy.memberSince(new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date));
}
