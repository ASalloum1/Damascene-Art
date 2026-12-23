// Arabic and English words of sign-in with Google (#390, ADR 0057), beside the button's own.
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { AUTH_COPY } from './authCopy.js';

const NOTICES = {
  ar: {
    cancelled: 'لم يكتمل الدخول عبر Google. أعد المحاولة، أو ادخل ببريدك وكلمة المرور.',
    google_unavailable: 'لم يصلنا تأكيد من Google. أعد المحاولة بعد قليل، أو ادخل ببريدك وكلمة المرور.',
    google_email_unverified: 'بريدك غير مؤكّد في حساب Google. أكّده هناك ثم أعد المحاولة.',
    google_sign_in_expired: 'انتهت مهلة الدخول عبر Google، أعد المحاولة.',
    google_sign_in_off: 'الدخول عبر Google غير متاح الآن. ادخل ببريدك وكلمة المرور.',
    // The same for every address, so that it does not tell which ones have an account.
    use_password: 'لا يمكن الدخول بهذا البريد عبر Google. ادخل ببريدك وكلمة المرور، أو أنشئ حساباً جديداً.',
    already_authenticated: 'أنت الآن داخل بحساب آخر، فسجّل الخروج منه أولاً.',
    failed: 'تعذّر الدخول عبر Google، حاول مرة أخرى.',
  },
  en: {
    cancelled: 'You did not finish signing in with Google. Try again, or use your email and password.',
    google_unavailable: 'Google did not confirm the sign-in. Try again shortly, or use your email and password.',
    google_email_unverified: 'Google has not verified your email address. Verify it there, then try again.',
    google_sign_in_expired: 'The sign-in with Google took too long. Please try again.',
    google_sign_in_off: 'Google sign-in is not available now. Use your email and password.',
    use_password: 'This email cannot sign in with Google. Use your email and password, or create an account.',
    already_authenticated: 'You are signed in to another account, so sign out of it first.',
    failed: 'Unable to sign in with Google. Please try again.',
  },
};

const withShared = (lang) => {
  const { disabled, network } = AUTH_COPY[lang].login.errors;
  return { ...NOTICES[lang], account_disabled: disabled, network, rate_limited: apiErrorMessage({ status: 429 }, { lang }) };
};

export const GOOGLE_COPY = {
  ar: {
    working: 'جارٍ الدخول عبر Google...',
    notices: withShared('ar'),
    wrongAddress: 'يعمل الدخول عبر Google من عنوان الموقع الأصلي فقط.',
    rightAddress: 'افتح الصفحة من هناك',
    staff: {
      title: 'هذا الحساب مخصّص لمدخل المدراء',
      line: 'الدخول عبر Google لحسابات العملاء. ادخل إلى حسابك ببريدك وكلمة المرور من مدخل المدراء.',
      go: 'دخول المدراء',
      back: 'العودة إلى تسجيل الدخول',
    },
  },
  en: {
    working: 'Signing you in with Google...',
    notices: withShared('en'),
    wrongAddress: 'Google sign-in works only from the site’s own address.',
    rightAddress: 'Open this page there',
    staff: {
      title: 'This account belongs to the staff portal',
      line: 'Google sign-in is for customer accounts. Use your email and password on the staff sign-in page.',
      go: 'Staff sign in',
      back: 'Back to sign in',
    },
  },
};
