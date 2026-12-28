import { Link } from 'react-router';
import type { Part } from './part';
import { customOrderTerms } from './policy';

export const RETURNS: Part[] = [
  {
    id: 'cancellation',
    title: { ar: 'إلغاء الطلب', en: 'Cancellation' },
    text: {
      ar: <>لإلغاء الطلب قبل الشحن، راسل الفريق عبر صفحة «<Link to="/contact">تواصل معنا</Link>». بعد الشحن داخل سوريا يمكنك رفض الطلب عند الباب.</>,
      en: <>To cancel before shipping, message the team through <Link to="/contact">Contact us</Link>. Inside Syria, you can refuse delivery at the door after shipping.</>,
    },
  },
  {
    id: 'window',
    title: { ar: 'مهلة إرجاع طلبات الموقع داخل سوريا', en: 'Return window for online orders inside Syria' },
    text: {
      ar: 'لديك 3 أيام من يوم الاستلام لإرجاع المنتج إذا غيّرت رأيك، أو للإبلاغ عن خطأ من المتجر أو تلف أثناء الشحن.',
      en: 'You have 3 days from the day of delivery to return a product if you change your mind or to report a store error or shipping damage.',
    },
  },
  {
    id: 'change-of-mind',
    title: { ar: 'إذا غيّرت رأيك', en: 'If you change your mind' },
    text: {
      ar: 'أحضر المنتج إلى أي فرع خلال المهلة، غير مستعمل وبحالته الأصلية مع كل ملحقاته. يفحصه الفرع، وعند القبول تسترد ثمنه نقداً من الفرع. لا تُسترد تكلفة الشحن. يحق للفرع رفض المنتج أو تخفيض المبلغ إذا لم يستوفِ الشروط.',
      en: 'Bring the product to any branch within the return window, unused and in its original condition with all its parts. The branch inspects it and, if accepted, refunds the product price in cash. Shipping is not refunded. The branch may refuse the return or reduce the refund if the product does not meet these conditions.',
    },
  },
  {
    id: 'damage',
    title: { ar: 'خطأ المتجر أو تلف الشحن', en: 'Store error or shipping damage' },
    text: {
      ar: 'تواصل مع الفريق خلال المهلة وأرسل صوراً لما وجدته. يدرس الفريق الحالة، فإذا ثبت الخطأ أو التلف، أحضر المنتج إلى أي فرع لاسترداد ثمنه كاملاً. وإلا يوضح لك الفريق السبب. تُردّ تكلفة الشحن التي دفعتها مرة واحدة فقط عند إرجاع الطلب كاملاً بسبب خطأ المتجر أو تلف الشحن.',
      en: 'Contact the team within the return window and send photos. The team reviews your case. If the error or damage is confirmed, bring the product to any branch for a full refund of its price. Otherwise, the team explains why. The shipping cost you paid is refunded only once, and only if you return the entire order because of a store error or shipping damage.',
    },
  },
  {
    id: 'refused-delivery',
    title: { ar: 'رفض الطلب عند الباب داخل سوريا', en: 'Refusing delivery inside Syria' },
    text: {
      ar: 'إذا رفضت الطلب كاملاً بسبب عيب فلا تدفع شيئاً. وإذا رفضته لأنك لم تعد تريده، تدفع تكلفة الشحن للمندوب فقط، دون ثمن المنتجات. في الحالتين يحدد الفريق الخطوات التالية بالتواصل معك أو مع المندوب.',
      en: 'If you refuse the whole order because of a defect, you pay nothing. If you no longer want it, pay only the shipping cost to the courier. In either case, the team decides the next steps with you or the courier.',
    },
  },
  {
    id: 'online-request',
    title: { ar: 'طلب الإرجاع من الموقع', en: 'Online return requests' },
    text: {
      ar: 'تقديم طلب إرجاع من «طلباتي» اختياري لمتابعة الحالة، ولا يغني عن إحضار المنتج إلى الفرع.',
      en: 'A return request under “My orders” is optional and lets you follow your case. You still need to bring the product to a branch.',
    },
  },
  {
    id: 'exchange',
    title: { ar: 'إذا أردت منتجاً آخر', en: 'If you want a different product' },
    text: {
      ar: 'لا يوجد استبدال مباشر. أرجع المنتج أو ألغِ الطلب، ثم قدّم طلباً جديداً بما تريد.',
      en: 'There is no direct exchange. Return the product or cancel the order, then place a new order.',
    },
  },
  {
    id: 'outside-syria',
    title: { ar: 'خارج سوريا', en: 'Outside Syria' },
    text: {
      ar: 'يمكنك إلغاء الطلب بالتواصل مع الفريق قبل الشحن. بعد الشحن، تواصل مع الفريق بشأن أي إرجاع أو عيب أو تلف، وكذلك لمعرفة مدة التوصيل وطريقة رد المبلغ.',
      en: 'Contact the team to cancel before shipping. After shipping, contact the team about any return, defect or damage, as well as delivery time and the refund method.',
    },
  },
  {
    id: 'custom-orders',
    title: { ar: 'الطلبات المخصصة وطلبات الجملة', en: 'Custom and wholesale orders' },
    text: customOrderTerms,
  },
];
