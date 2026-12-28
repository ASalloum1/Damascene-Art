// The words of sign-in and register, as the shop has them (#250).
import type { Lang } from '../../lib/lang';

const REQUIRED_FOR = {
  ar: {
    cart: 'لعرض سلتك',
    wishlist: 'لعرض قائمة المفضلة',
    checkout: 'لإتمام طلبك',
    account: 'للوصول إلى حسابك',
    addresses: 'لإدارة عناوينك',
    'my-orders': 'لعرض طلباتك',
    'my-reviews': 'لعرض تقييماتك',
    product: 'لتقييم المنتج',
    custom: 'لطلب منتج مخصّص',
    scene: 'لتصنع مشهداً لمنتج',
  },
  en: {
    cart: 'to see your cart',
    wishlist: 'to see your wishlist',
    checkout: 'to complete your order',
    account: 'to open your account',
    addresses: 'to manage your addresses',
    'my-orders': 'to see your orders',
    'my-reviews': 'to see your reviews',
    product: 'to review this product',
    custom: 'to request a custom product',
    scene: 'to create a scene with a product',
  },
};

/** The page of the address, by its first part. */
const PAGES: Record<string, keyof typeof REQUIRED_FOR.ar> = {
  cart: 'cart', wishlist: 'wishlist', checkout: 'checkout', account: 'account', addresses: 'addresses', orders: 'my-orders', reviews: 'my-reviews', products: 'product', 'custom-order': 'custom', 'scene-editor': 'scene',
};
/** "Sign in to see your orders." for the page that sent the visitor here, or null. */
export function requiredForHint(from: string | null, lang: Lang) {
  const page = PAGES[from?.split(/[/?#]/)[1] ?? ''];
  // Anybody may read a product's page. Only its review form sends the visitor here.
  if (!page || (page === 'product' && !from?.endsWith('#your-review'))) return null;
  const purpose = REQUIRED_FOR[lang][page];
  return lang === 'en' ? `Sign in ${purpose}.` : `سجّل الدخول ${purpose}.`;
}

export const AUTH_COPY = {
  ar: {
    loginLine: 'حسابك يحفظ طلباتك وتتبّعها، والمنتجات التي أحببتها، وعناوين التوصيل.',
    registerLine: 'أنشئ حسابك لتتابع طلباتك، وتحفظ المنتجات التي تحبها، وتختار عنوان التوصيل بسهولة.',
    keeps: ['طلباتك وتتبّعها', 'المفضلة', 'عناوين التوصيل'],
    tabs: { label: 'الدخول أو إنشاء حساب', login: 'تسجيل الدخول', register: 'إنشاء حساب' },
    login: {
      title: 'تسجيل الدخول',
      welcome: 'أهلاً بعودتك',
      welcomeLine: 'سجّل الدخول لتتابع طلباتك ومفضلتك.',
      email: 'البريد الإلكتروني',
      password: 'كلمة المرور',
      remember: 'تذكرني',
      rememberHint: 'يبقى دخولك 30 يوماً على هذا الجهاز.',
      submit: 'تسجيل الدخول',
      submitting: 'جارٍ تسجيل الدخول…',
      forgotPassword: 'نسيت كلمة المرور؟',
      noAccount: 'ليس لديك حساب؟',
      register: 'سجّل الآن',
      staff: 'دخول المدراء',
      staffLine: 'تعمل في المتجر؟',
      errors: {
        empty: 'أدخل بريدك الإلكتروني وكلمة المرور.',
        invalid: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
        wrong_portal: 'هذا الحساب مخصّص لمدخل المدراء.',
        disabled: 'هذا الحساب معطّل.',
        not_activated: 'حسابك لم يُفعّل بعد.',
        failed: 'تعذّر تسجيل الدخول، أعد المحاولة.',
        network: 'تعذّر الاتصال بالخادم، أعد المحاولة.',
      },
      fieldRequired: 'هذا الحقل مطلوب',
    },
    register: {
      title: 'إنشاء حساب جديد',
      line: 'نحتاج بياناتك لنوصل طلباتك ونتواصل معك بشأنها.',
      groups: { you: 'بياناتك', password: 'كلمة المرور' },
      firstName: 'الاسم الأول',
      lastName: 'اسم العائلة',
      email: 'البريد الإلكتروني',
      phone: 'رقم الهاتف',
      password: 'كلمة المرور',
      passwordHint: '8 أحرف على الأقل.',
      confirm: 'تأكيد كلمة المرور',
      placeholders: { firstName: 'أحمد', lastName: 'الشامي' },
      submit: 'إنشاء الحساب',
      submitting: 'جارٍ إنشاء الحساب…',
      haveAccount: 'لديك حساب؟',
      login: 'سجّل الدخول',
      errors: {
        fields: 'راجع الحقول المظللة ثم أعد المحاولة.',
        rate_limited: 'محاولات كثيرة لإنشاء حساب، انتظر بضع دقائق ثم أعد المحاولة.',
        failed: 'تعذّر إنشاء الحساب، راجع بياناتك ثم أعد المحاولة.',
      },
      field: {
        required: 'هذا الحقل مطلوب',
        email: 'أدخل بريداً إلكترونياً صحيحاً.',
        emailTooLong: 'البريد الإلكتروني أطول من المسموح.',
        short: 'كلمة المرور 8 أحرف على الأقل',
        mismatch: 'التأكيد لا يطابق كلمة المرور',
        tooLong: 'القيمة أطول من المسموح',
        invalid: 'القيمة غير صالحة',
      },
    },
  },
  en: {
    loginLine: 'Your account keeps your orders and their tracking, the products you love, and your delivery addresses.',
    registerLine: 'Create an account to follow your orders, keep the products you love, and choose a delivery address with ease.',
    keeps: ['Orders and tracking', 'Wishlist', 'Delivery addresses'],
    tabs: { label: 'Sign in or create an account', login: 'Sign in', register: 'Create account' },
    login: {
      title: 'Sign in',
      welcome: 'Welcome back',
      welcomeLine: 'Sign in to follow your orders and your wishlist.',
      email: 'Email address',
      password: 'Password',
      remember: 'Remember me',
      rememberHint: 'Stay signed in on this device for 30 days.',
      submit: 'Sign in',
      submitting: 'Signing in…',
      forgotPassword: 'Forgot your password?',
      noAccount: 'No account yet?',
      register: 'Register',
      staff: 'Staff sign in',
      staffLine: 'Work at the store?',
      errors: {
        empty: 'Enter your email and password.',
        invalid: 'Email or password is incorrect.',
        wrong_portal: 'This account belongs to the staff portal.',
        disabled: 'This account is disabled.',
        not_activated: 'Your account is not activated yet.',
        failed: 'Could not sign in. Try again.',
        network: 'Could not reach the server. Try again.',
      },
      fieldRequired: 'This field is required',
    },
    register: {
      title: 'Create an account',
      line: 'We need your details to deliver your orders and contact you about them.',
      groups: { you: 'Your details', password: 'Password' },
      firstName: 'First name',
      lastName: 'Last name',
      email: 'Email address',
      phone: 'Phone number',
      password: 'Password',
      passwordHint: 'At least 8 characters.',
      confirm: 'Confirm password',
      placeholders: { firstName: 'Ahmad', lastName: 'Al-Shami' },
      submit: 'Create account',
      submitting: 'Creating account…',
      haveAccount: 'Already have an account?',
      login: 'Sign in',
      errors: {
        fields: 'Check the highlighted fields and try again.',
        rate_limited: 'Too many attempts to create an account. Wait a few minutes and try again.',
        failed: 'Could not create the account. Check your details and try again.',
      },
      field: {
        required: 'This field is required',
        email: 'Enter a valid email address.',
        emailTooLong: 'This email is too long.',
        short: 'Use at least 8 characters',
        mismatch: 'The confirmation does not match the password',
        tooLong: 'This is longer than allowed',
        invalid: 'This value is not valid',
      },
    },
  },
};
