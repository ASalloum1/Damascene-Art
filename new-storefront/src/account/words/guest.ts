// Why a guest has to sign in, for `<Private guest={…}>` (parts/Private): said before the sign-in page opens, never after it.
export const GUEST_WORDS = {
  ar: {
    account: 'بياناتك وطلباتك محفوظة في حسابك. سجّل الدخول لتراها، ثم تعود إلى هذه الصفحة.',
    addresses: 'عناوين التوصيل محفوظة في حسابك. سجّل الدخول لتراها أو تضيف عنواناً، ثم تعود إلى هذه الصفحة.',
    wishlist: 'المنتجات التي تحفظها تبقى في حسابك وتجدها على أي جهاز. سجّل الدخول لتراها، ثم تعود إلى هذه الصفحة.',
    reviews: 'تقييماتك محفوظة في حسابك. سجّل الدخول لتراها أو تقيّم ما اشتريته، ثم تعود إلى هذه الصفحة.',
    cart: 'سلتك محفوظة في حسابك وتجدها على أي جهاز. سجّل الدخول لترى ما فيها، ثم تعود إلى هذه الصفحة.',
    checkout: 'تحتاج إلى حساب لتطلب وتتابع أين وصل طلبك. سجّل الدخول، ثم تعود إلى إتمام الطلب.',
    signIn: 'تسجيل الدخول',
    register: 'ليس عندي حساب، أريد إنشاء واحد',
  },
  en: {
    account: 'Your details and orders are kept in your account. Sign in to see them, and you come back to this page.',
    addresses: 'Your delivery addresses are kept in your account. Sign in to see them or to add one, and you come back to this page.',
    wishlist: 'The products you save stay in your account, on every device. Sign in to see them, and you come back to this page.',
    reviews: 'Your reviews are kept in your account. Sign in to see them or to review what you bought, and you come back to this page.',
    cart: 'Your cart is kept in your account, on every device. Sign in to see what is in it, and you come back to this page.',
    checkout: 'You need an account to order and to follow where your order is. Sign in, and you come back to the checkout.',
    signIn: 'Sign in',
    register: 'I have no account yet, create one',
  },
};
/** Above a form that opened again with what was typed on an earlier visit (`draft.ts`). */
export const KEPT_WORDS = { ar: 'أبقينا ما كتبته هنا من قبل. لم يُحفظ بعد.', en: 'We kept what you typed here before. It is not saved yet.' };
