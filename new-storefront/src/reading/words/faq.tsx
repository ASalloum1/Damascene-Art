import { Link } from 'react-router';
import type { Part } from './part';
import { customOrderTerms, outsideSyria } from './policy';

export const FAQ: Part[] = [
  {
    id: 'handmade',
    title: { ar: 'هل المنتجات مصنوعة يدوياً بالكامل؟', en: 'Are the products entirely handmade?' },
    text: {
      ar: 'نعم، جميع منتجاتنا مصنوعة يدوياً بالكامل بأيدي حرفيين سوريين متخصصين. كل منتج فريد ومميز.',
      en: 'Yes, skilled Syrian artisans make all our products by hand. Each product is unique.',
    },
  },
  {
    id: 'shipping',
    title: { ar: 'كيف يتم الشحن داخل سوريا؟', en: 'How does shipping work inside Syria?' },
    text: {
      ar: 'نقدّم الشحن العادي فقط. الشحن غير مجاني ولا تُحدّد تكلفته مسبقاً. تدفع تكلفة الشحن للمندوب عند الاستلام، منفصلة عن ثمن المنتجات. تختلف مدة التوصيل حسب المدينة وشركة الشحن.',
      en: 'We offer standard shipping only. Shipping is not free and the cost is not fixed in advance. You pay the courier on delivery, separately from the product price. Delivery time varies by city and shipping company.',
    },
  },
  {
    id: 'outside-syria',
    title: { ar: 'هل يمكنني الطلب من خارج سوريا؟', en: 'Can I order from outside Syria?' },
    text: outsideSyria,
  },
  {
    id: 'packaging',
    title: { ar: 'هل أختار طريقة التغليف؟', en: 'Can I choose the packaging?' },
    text: {
      ar: 'يحدّد المتجر طريقة التغليف. لا توجد خيارات أو رسوم للتغليف.',
      en: 'The store chooses the packaging. There are no packaging options or fees.',
    },
  },
  {
    id: 'custom-orders',
    title: { ar: 'كيف أطلب منتجاً بمواصفاتي أو أقدّم طلب جملة؟', en: 'How do I arrange a custom or wholesale order?' },
    text: customOrderTerms,
  },
  {
    id: 'returns',
    title: { ar: 'هل يمكنني إرجاع طلب من الموقع داخل سوريا؟', en: 'Can I return an online order inside Syria?' },
    text: {
      ar: <>إذا غيّرت رأيك، لديك 3 أيام من يوم الاستلام لإحضار المنتج غير مستعمل وبحالته الأصلية مع كل ملحقاته إلى أي فرع. عند القبول تسترد ثمنه نقداً دون تكلفة الشحن. لا يوجد استبدال مباشر. راجع <Link to="/return-policy">سياسة الإرجاع</Link> لمعرفة شروط الإلغاء والرفض عند الباب والإرجاع خارج سوريا.</>,
      en: <>If you change your mind, you have 3 days from delivery to bring the unused product in its original condition with all its parts to any branch. If accepted, the branch refunds the product price in cash. Shipping is not refunded. There is no direct exchange. See our <Link to="/return-policy">Return Policy</Link> for cancellations, refusals at the door and returns outside Syria.</>,
    },
  },
  {
    id: 'damage',
    title: { ar: 'ماذا أفعل عند وجود خطأ من المتجر أو تلف أثناء الشحن داخل سوريا؟', en: 'What if there is a store error or shipping damage inside Syria?' },
    text: {
      ar: <>أرسل صوراً عبر صفحة «<Link to="/contact">تواصل معنا</Link>» خلال 3 أيام من يوم الاستلام. إذا ثبت الخطأ أو التلف، أحضر المنتج إلى أي فرع لاسترداد ثمنه كاملاً. نردّ تكلفة الشحن مرة واحدة فقط عند إرجاع الطلب كاملاً بسبب الخطأ أو التلف.</>,
      en: <>Send photos through <Link to="/contact">Contact us</Link> within 3 days of delivery. If confirmed, bring the product to any branch for a full refund of its price. We refund shipping once, only if you return the entire order because of the error or damage.</>,
    },
  },
];
