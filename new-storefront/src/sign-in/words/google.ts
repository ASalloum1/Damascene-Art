// Arabic and English words of sign-in with Google (#390, #391, ADR 0057), beside the button's own.
import { apiErrorMessage } from '@shared/apiErrorMessages.mjs';
import type { Lang } from '../../lib/lang';
import { AUTH_COPY } from './auth';

const NOTICES = {
  ar: {
    cancelled: 'لم يكتمل الدخول عبر Google. أعد المحاولة، أو ادخل ببريدك وكلمة المرور.',
    google_unavailable: 'لم يصلنا تأكيد من Google. أعد المحاولة بعد قليل، أو ادخل ببريدك وكلمة المرور.',
    google_email_unverified: 'بريدك غير مؤكّد في حساب Google. أكّده هناك ثم أعد المحاولة.',
    google_sign_in_expired: 'انتهت مهلة الدخول عبر Google، أعد المحاولة.',
    google_sign_in_off: 'الدخول عبر Google غير متاح الآن. ادخل ببريدك وكلمة المرور.',
    wrong_password: 'كلمة المرور غير صحيحة.',
    already_authenticated: 'أنت الآن داخل بحساب آخر، فسجّل الخروج منه أولاً.',
    failed: 'تعذّر الدخول عبر Google، أعد المحاولة.',
  },
  en: {
    cancelled: 'You did not finish signing in with Google. Try again, or use your email and password.',
    google_unavailable: 'Google did not confirm the sign-in. Try again shortly, or use your email and password.',
    google_email_unverified: 'Google has not verified your email address. Verify it there, then try again.',
    google_sign_in_expired: 'The sign-in with Google took too long. Try again.',
    google_sign_in_off: 'Google sign-in is not available now. Use your email and password.',
    wrong_password: 'The password is incorrect.',
    already_authenticated: 'You are signed in to another account, so sign out of it first.',
    failed: 'Could not sign in with Google. Try again.',
  },
};

const withShared = (lang: Lang): Record<string, string> => {
  const { disabled, network } = AUTH_COPY[lang].login.errors;
  return { ...NOTICES[lang], account_disabled: disabled, network, rate_limited: apiErrorMessage({ status: 429 }, { lang }) };
};

export const GOOGLE_COPY = {
  ar: {
    working: 'جارٍ الدخول عبر Google…',
    notices: withShared('ar'),
    wrongAddress: 'يعمل الدخول عبر Google من عنوان الموقع الأصلي فقط.',
    rightAddress: 'افتح الصفحة من هناك',
    back: 'العودة إلى تسجيل الدخول',
    // `line` says that the address has an account here, and nothing else about it: only its password opens the rest.
    // `linkedLine` names no address, because the linked account has another one than Google (ADR 0057).
    password: {
      title: 'أدخل كلمة مرور حسابك',
      linkedLine: 'حساب Google الذي اخترته مربوط بحساب لدينا. أدخل كلمة مرور حسابك على موقعنا هذه المرة فقط لنتأكد من أنه ما زال لك، وبعدها تدخل عبر Google دون كلمة مرور.',
      line: ['لدينا حساب بالبريد ', '. أدخل كلمة مروره هذه المرة فقط لنتأكد من أنه لك، وبعدها تدخل عبر Google دون كلمة مرور.'],
    },
    staff: {
      title: 'هذا الحساب مخصّص لمدخل المدراء',
      line: 'الدخول عبر Google لحسابات العملاء. ادخل إلى حسابك ببريدك وكلمة المرور من مدخل المدراء.',
      go: 'دخول المدراء',
    },
  },
  en: {
    working: 'Signing you in with Google…',
    notices: withShared('en'),
    wrongAddress: 'Google sign-in works only from the site’s own address.',
    rightAddress: 'Open this page there',
    back: 'Back to sign in',
    password: {
      title: 'Enter your account’s password',
      linkedLine: 'The Google account you chose is linked to an account with us. Enter that account’s password this one time, so we know it is still yours. After that, Google signs you in without it.',
      line: ['We have an account with ', '. Enter its password this one time, so we know it is yours. After that, Google signs you in without it.'],
    },
    staff: {
      title: 'This account belongs to the staff portal',
      line: 'Google sign-in is for customer accounts. Use your email and password on the staff sign-in page.',
      go: 'Staff sign in',
    },
  },
};
