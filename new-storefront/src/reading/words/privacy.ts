import type { Part } from './part';

export const PRIVACY: Part[] = [
  {
    id: 'data',
    title: { ar: 'جمع البيانات', en: 'Data we collect' },
    text: {
      ar: 'نستخدم الاسم والبريد الإلكتروني ورقم الهاتف والعنوان لإدارة حسابك ومعالجة طلباتك وتوصيلها. وإذا دخلت عبر Google، نأخذ منه فقط اسمك وبريدك الإلكتروني وصورتك، والرقم الذي يميّز به حسابك لنعرفه عندما تدخل مرة أخرى.',
      en: 'We use your name, email address, phone number and address to manage your account and process and deliver your orders. If you sign in with Google, we take only your name, email address and picture from it, and the number that Google gives your account, so that we know it the next time.',
    },
  },
  {
    id: 'protection',
    title: { ar: 'حماية البيانات', en: 'Protecting your data' },
    text: {
      ar: 'لا نبيع بياناتك. تعمل بعض ميزات الموقع بالذكاء الاصطناعي لدى شركات أخرى، فنرسل إليها ما تكتبه للمساعد، وصورة غرفتك عندما تجرّب المنتج فيها، ونص تقييمك، لتشغيل هذه الميزات فقط.',
      en: 'We do not sell your data. Some features of the site use artificial intelligence run by other companies. We send them what you write to the assistant, the photo of your room when you try a product in it, and the text of your review, only to make these features work.',
    },
  },
  {
    id: 'cookies',
    title: { ar: 'ملفات الكوكيز', en: 'Cookies' },
    text: {
      ar: 'نستخدم الكوكيز لتحسين تجربة التصفح وتذكر تفضيلاتك.',
      en: 'We use cookies to improve your browsing experience and remember your preferences.',
    },
  },
  {
    id: 'terms',
    title: { ar: 'شروط الاستخدام', en: 'Terms of use' },
    text: {
      ar: 'باستخدام الموقع فإنك توافق على شروطنا. جميع المنتجات محمية بحقوق الملكية الفكرية.',
      en: 'By using this site, you agree to our terms. All products are protected by intellectual property rights.',
    },
  },
];
