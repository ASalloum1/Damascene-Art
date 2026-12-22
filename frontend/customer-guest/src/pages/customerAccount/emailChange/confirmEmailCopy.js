// Arabic and English copy of the page behind the link sent to a customer's new email (#385, ADR 0055).
export const CONFIRM_EMAIL_COPY = {
  ar: {
    working: { title: 'جارٍ تأكيد بريدك...' },
    already_confirmed: { title: 'بريدك مؤكّد', line: 'استخدمه لتسجيل الدخول إلى حسابك.' },
    link_expired: { title: 'انتهت صلاحية الرابط', line: 'يعمل رابط التأكيد لمدة 24 ساعة، وبقي بريد حسابك كما هو. غيّره مرة أخرى من صفحة حسابك ليصلك رابط جديد.' },
    link_invalid: { title: 'هذا الرابط لا يعمل', line: 'افتح الرابط من آخر رسالة وصلتك منا. إن لم تجدها، فغيّر بريدك مرة أخرى من صفحة حسابك.' },
    other_account: { title: 'هذا الرابط يخص حساباً آخر', line: 'لم يتغيّر شيء. سجّل الخروج من هذا الحساب، ثم افتح الرابط من الرسالة مرة أخرى.' },
    email_taken: { title: 'هذا البريد مستخدم في حساب آخر', line: 'بقي بريد حسابك كما هو. اختر بريداً آخر من صفحة حسابك.' },
    failed: { title: 'تعذّر تأكيد البريد' },
    confirmed: 'تم تأكيد بريدك الجديد. استخدمه لتسجيل الدخول من الآن.',
    account: 'فتح حسابي',
    signOut: 'تسجيل الخروج',
    retry: 'إعادة المحاولة',
  },
  en: {
    working: { title: 'Confirming your email...' },
    already_confirmed: { title: 'Your email is confirmed', line: 'Use it to sign in to your account.' },
    link_expired: { title: 'This link has expired', line: 'A confirmation link works for 24 hours, and your account keeps its email. Change it again on your account page to get a new link.' },
    link_invalid: { title: 'This link does not work', line: 'Open the link in the latest message we sent you. If you cannot find it, change your email again on your account page.' },
    other_account: { title: 'This link belongs to another account', line: 'Nothing has changed. Sign out of this account, then open the link in the message again.' },
    email_taken: { title: 'Another account uses this email', line: 'Your account keeps its email. Choose another one on your account page.' },
    failed: { title: 'Could not confirm the email' },
    confirmed: 'Your new email is confirmed. Use it to sign in from now on.',
    account: 'Open my account',
    signOut: 'Sign out',
    retry: 'Try again',
  },
};
