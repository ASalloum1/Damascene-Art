// The words of the staff "الملف الشخصي" page (staffProfile/ProfilePage.jsx), the form <-> API mapping
// and the reading of a refused form. Every string uses 0-9 digits in both languages (#57).
import { countWords } from './countWords.mjs';

const AR = {
  loading: 'جارٍ تحميل الملف الشخصي…',
  loadFailed: 'تعذّر تحميل الملف الشخصي',
  personalTitle: 'المعلومات الشخصية',
  firstName: 'الاسم الأول',
  lastName: 'اسم العائلة',
  email: 'البريد الإلكتروني',
  phone: 'رقم الهاتف',
  address: 'العنوان',
  store: 'المتجر',
  role: 'الدور',
  save: 'حفظ التعديلات',
  saving: 'جارٍ الحفظ…',
  saved: 'تم حفظ المعلومات الشخصية',
  saveFailed: 'تعذّر حفظ المعلومات الشخصية، حاول مرة أخرى',
  undo: 'تراجع عن التعديلات',
  personalNote: 'اسمك كما يراه زملاؤك في الرسائل والسجلّات.',
  emailHint: 'تسجّل الدخول بهذا البريد.',
  emailChanged: 'بعد الحفظ تسجّل الدخول بهذا البريد الجديد.',
  addPhoto: 'إضافة صورة',
  changePhoto: 'تغيير الصورة',
  removePhoto: 'إزالة الصورة',
  photoNote: (mb) => `تظهر في زر حسابك. JPEG أو PNG أو WebP حتى ${mb} MB.`,
  photoWrong: (mb) => `لم تُقبل الصورة. اختر JPEG أو PNG أو WebP لا يتجاوز ${mb} MB.`,
  photoFailed: 'تعذّر حفظ الصورة. أعد المحاولة.',
  photoRemoveFailed: 'تعذّرت إزالة الصورة. أعد المحاولة.',
  photoSaved: 'تم حفظ الصورة',
  photoRemoved: 'تمت إزالة الصورة',
  passwordTitle: 'تغيير كلمة المرور',
  passwordNote: 'بعد التغيير يخرج حسابك من كل الأجهزة، وهذا منها، وتسجّل الدخول بالكلمة الجديدة.',
  passwordNotePhones: 'وتنفصل الهواتف المقترنة بصندوق البيع، ويلزم ربطها من جديد.',
  passwordForgotten: 'نسيتها؟ يعيّن لك مدير المتاجر كلمة جديدة.',
  passwordRule: '8 أحرف على الأقل.',
  currentPassword: 'كلمة المرور الحالية',
  newPassword: 'كلمة المرور الجديدة',
  confirmPassword: 'تأكيد كلمة المرور',
  updatePassword: 'تحديث كلمة المرور',
  updatingPassword: 'جارٍ التحديث…',
  passwordChanged: 'تم تحديث كلمة المرور. سجّل الدخول من جديد.',
  passwordMissing: 'يرجى ملء جميع حقول كلمة المرور',
  passwordShort: 'كلمة المرور الجديدة 8 أحرف على الأقل',
  passwordMismatch: 'كلمة المرور الجديدة وتأكيدها غير متطابقتين',
  currentPasswordWrong: 'كلمة المرور الحالية غير صحيحة',
  passwordFailed: 'تعذّر تحديث كلمة المرور، حاول مرة أخرى',
  required: 'هذا الحقل مطلوب',
  invalidEmail: 'أدخل بريداً إلكترونياً صالحاً',
  emailTaken: 'هذا البريد مستخدم لحساب آخر',
  invalidValue: 'قيمة غير صالحة',
  strength: ['', 'ضعيفة', 'متوسطة', 'جيدة', 'قوية'],
  devicesTitle: 'الأجهزة',
  devicesNote: 'الأجهزة التي حسابك مفتوح عليها الآن.',
  devicesLoading: 'جارٍ تحميل الأجهزة…',
  devicesFailed: 'تعذّر تحميل الأجهزة',
  thisDevice: 'هذا الجهاز',
  lastUsed: (time) => `آخر استخدام: ${time}`,
  allDevices: (count) => `عرض الأجهزة كلها (${count})`,
  onlyHere: 'حسابك مفتوح على هذا الجهاز وحده.',
  endOthers: 'تسجيل الخروج من الأجهزة الأخرى',
  endOthersNote: 'من يعمل على أحدها الآن يسجّل الدخول من جديد.',
  endedOthers: (count) => `تم تسجيل الخروج من ${countWords('device', count, 'ar', { afterPreposition: true })}`,
  endOthersFailed: 'تعذّر تسجيل الخروج من الأجهزة الأخرى. أعد المحاولة.',
  joined: 'تاريخ الانضمام',
  roles: {
    admin: 'مدير المتاجر',
    'store-manager': 'مدير متجر',
    'online-manager': 'مدير متجر إلكتروني',
  },
};

const EN = {
  loading: 'Loading your profile…',
  loadFailed: 'Your profile could not be loaded',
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
  undo: 'Undo changes',
  personalNote: 'Your name as your colleagues see it in messages and logs.',
  emailHint: 'You sign in with this email.',
  emailChanged: 'After saving, you sign in with this new email.',
  addPhoto: 'Add a photo',
  changePhoto: 'Change photo',
  removePhoto: 'Remove photo',
  photoNote: (mb) => `Shown on your account button. JPEG, PNG or WebP, up to ${mb} MB.`,
  photoWrong: (mb) => `The photo was not accepted. Choose a JPEG, PNG or WebP of at most ${mb} MB.`,
  photoFailed: 'The photo could not be saved. Try again.',
  photoRemoveFailed: 'The photo could not be removed. Try again.',
  photoSaved: 'Your photo was saved',
  photoRemoved: 'Your photo was removed',
  passwordTitle: 'Change password',
  passwordNote: 'After the change your account is signed out on every device, this one too, and you sign in with the new password.',
  passwordNotePhones: 'Phones paired with the till are disconnected and need pairing again.',
  passwordForgotten: 'Forgot it? The Stores Manager can set a new one for you.',
  passwordRule: 'At least 8 characters.',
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
  required: 'This field is required',
  invalidEmail: 'Enter a valid email address',
  emailTaken: 'This email belongs to another account',
  invalidValue: 'Invalid value',
  strength: ['', 'Weak', 'Fair', 'Good', 'Strong'],
  devicesTitle: 'Devices',
  devicesNote: 'The devices your account is open on now.',
  devicesLoading: 'Loading devices…',
  devicesFailed: 'The devices could not be loaded',
  thisDevice: 'This device',
  lastUsed: (time) => `Last used: ${time}`,
  allDevices: (count) => `Show all devices (${count})`,
  onlyHere: 'Your account is open on this device only.',
  endOthers: 'Sign out the other devices',
  endOthersNote: 'Whoever is working on one of them has to sign in again.',
  endedOthers: (count) => `Signed out on ${countWords('device', count, 'en')}`,
  endOthersFailed: 'The other devices could not be signed out. Try again.',
  joined: 'Joined',
  roles: {
    admin: 'Stores Manager',
    'store-manager': 'Store manager',
    'online-manager': 'Online manager',
  },
};

export function staffProfileCopy(english) {
  return english ? EN : AR;
}

/** Each word's own name, for a form that keeps what went wrong and says it in the language of the moment. */
export const COPY_KEYS = Object.freeze(Object.fromEntries(Object.keys(AR).map((key) => [key, key])));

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

/** "كانون الأول 2026" / "December 2026", or null. */
export function profileJoinedMonth(registeredAt, english) {
  if (!registeredAt) return null;
  const date = new Date(registeredAt);
  if (Number.isNaN(date.getTime())) return null;
  const locale = english ? 'en-GB' : 'ar-SY-u-nu-latn';
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
}
