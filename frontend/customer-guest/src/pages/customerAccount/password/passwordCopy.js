// Arabic and English copy of a forgotten password (#384) and of a first one (#392). The words of the
// public pages are the same for every address: they never learn whether one has an account (ADR 0055).
// `first` speaks to a signed-in customer about their own inbox.
import { ACTIVATION_COPY } from '../activation/activationCopy.js';

const arabicLink = ACTIVATION_COPY.ar.newLink;
const englishLink = ACTIVATION_COPY.en.newLink;
const arabicHelp = 'لم تصلك الرسالة؟ ابحث في مجلد البريد غير المرغوب، أو اطلب رابطاً جديداً. الرابط صالح لمدة ساعة.';
const englishHelp = 'No message? Look in your spam folder, or ask for a new link. The link is valid for one hour.';

export const PASSWORD_COPY = {
  ar: {
    forgot: {
      title: 'نسيت كلمة المرور؟',
      line: 'اكتب بريد حسابك لنرسل إليك رابطاً تختار منه كلمة مرور جديدة.',
      remembered: 'تذكّرتها؟',
      login: 'سجّل الدخول',
      link: { ...arabicLink, send: 'إرسال الرابط' },
    },
    sent: {
      title: 'افتح بريدك الإلكتروني',
      lineTo: ['إن كان لديك حساب بالبريد ', '، فسيصلك عليه قريباً رابط تختار منه كلمة مرور جديدة.'],
      help: arabicHelp,
      wrongAddress: 'كتبت بريداً خاطئاً؟',
      change: 'اكتب بريداً آخر',
      link: { ...arabicLink, sent: 'إن كان لديك حساب بهذا البريد، فسيصلك رابط جديد قريباً.' },
    },
    reset: {
      title: 'كلمة مرور جديدة',
      line: 'اختر كلمة مرور جديدة لحسابك، ثم سجّل الدخول بها.',
      save: 'حفظ كلمة المرور',
      saving: 'جارٍ الحفظ...',
      saved: 'تم تغيير كلمة المرور، سجّل الدخول بها الآن.',
      savedElsewhere: 'تم تغيير كلمة المرور. أنت الآن داخل بحساب آخر، فسجّل الخروج منه أولاً.',
      errors: {
        fields: 'راجع الحقول المظللة ثم أعد المحاولة.',
        failed: 'تعذّر حفظ كلمة المرور، حاول مرة أخرى.',
      },
    },
    over: {
      title: 'هذا الرابط لم يعد يعمل',
      line: 'يعمل الرابط لمدة ساعة ومرة واحدة، والرابط الأحدث يحلّ محلّ ما قبله. اطلب رابطاً جديداً لتختار كلمة المرور.',
      askAgain: 'طلب رابط جديد',
    },
    first: {
      line: 'تدخل إلى حسابك عبر Google. أنشئ كلمة مرور لتسجّل الدخول ببريدك أيضاً.',
      create: 'إنشاء كلمة مرور',
      lineTo: ['ستصلك قريباً رسالة على ', '. افتحها واضغط الزر الذي فيها لتختار كلمة المرور، ثم سجّل الدخول بها.'],
      help: arabicHelp,
      again: arabicLink.send,
      sentAgain: 'سيصلك رابط جديد قريباً، والرابط السابق لم يعد يعمل.',
      tooMany: 'طلبات كثيرة لرابط جديد. أعد المحاولة بعد ساعة.',
    },
  },
  en: {
    forgot: {
      title: 'Forgot your password?',
      line: 'Enter the email of your account and we will send you a link to choose a new password.',
      remembered: 'Remembered it?',
      login: 'Sign in',
      link: { ...englishLink, send: 'Send the link' },
    },
    sent: {
      title: 'Check your email',
      lineTo: ['If you have an account with ', ', a link to choose a new password will reach it soon.'],
      help: englishHelp,
      wrongAddress: 'Wrong email address?',
      change: 'Enter another one',
      link: { ...englishLink, sent: 'If you have an account with this email, a new link will reach you soon.' },
    },
    reset: {
      title: 'New password',
      line: 'Choose a new password for your account, then sign in with it.',
      save: 'Save password',
      saving: 'Saving...',
      saved: 'Your password has changed. Sign in with it now.',
      savedElsewhere: 'The password has changed. You are signed in to another account, so sign out of it first.',
      errors: {
        fields: 'Check the highlighted fields and try again.',
        failed: 'Could not save the password. Please try again.',
      },
    },
    over: {
      title: 'This link no longer works',
      line: 'A link works for one hour and once, and a newer link replaces the one before it. Ask for a new link to choose your password.',
      askAgain: 'Ask for a new link',
    },
    first: {
      line: 'You sign in with Google. Create a password to sign in with your email too.',
      create: 'Create password',
      lineTo: ['A message will reach you soon at ', '. Open it, press the button inside to choose your password, then sign in with it.'],
      help: englishHelp,
      again: englishLink.send,
      sentAgain: 'A new link will reach you soon. The earlier one no longer works.',
      tooMany: 'Too many requests for a new link. Try again in an hour.',
    },
  },
};
