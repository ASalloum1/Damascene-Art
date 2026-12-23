import { useAccountLanguage } from './customerAccount/format.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { StoreSurface } from '../components/StoreSurface.jsx';
import { FAQItem } from '../components/FAQItem.jsx';
import { PolicyLink } from '../components/PolicyLink.jsx';
import { customOrderTerms, outsideSyria } from './policyCopy.js';
import styles from './FAQPage.module.css';

const faqs = [
  {
    question: { ar: 'هل المنتجات مصنوعة يدوياً بالكامل؟', en: 'Are the products entirely handmade?' },
    answer: {
      ar: 'نعم، جميع منتجاتنا مصنوعة يدوياً بالكامل بأيدي حرفيين سوريين متخصصين. كل منتج فريد ومميز.',
      en: 'Yes, skilled Syrian artisans make all our products by hand. Each product is unique.',
    },
  },
  {
    question: { ar: 'كيف يتم الشحن داخل سوريا؟', en: 'How does shipping work inside Syria?' },
    answer: {
      ar: 'نقدّم الشحن العادي فقط. الشحن غير مجاني ولا تُحدّد تكلفته مسبقاً. تدفع تكلفة الشحن للمندوب عند الاستلام، منفصلة عن ثمن المنتجات. تختلف مدة التوصيل حسب المدينة وشركة الشحن.',
      en: 'We offer standard shipping only. Shipping is not free and the cost is not fixed in advance. You pay the courier on delivery, separately from the product price. Delivery time varies by city and shipping company.',
    },
  },
  {
    question: { ar: 'هل يمكنني الطلب من خارج سوريا؟', en: 'Can I order from outside Syria?' },
    answer: outsideSyria,
  },
  {
    question: { ar: 'هل أختار طريقة التغليف؟', en: 'Can I choose the packaging?' },
    answer: {
      ar: 'يحدّد المتجر طريقة التغليف. لا توجد خيارات أو رسوم للتغليف.',
      en: 'The store chooses the packaging. There are no packaging options or fees.',
    },
  },
  {
    question: { ar: 'كيف أطلب منتجاً بمواصفاتي أو أقدّم طلب جملة؟', en: 'How do I arrange a custom or wholesale order?' },
    answer: customOrderTerms,
  },
];

export function FAQPage({ onNavigate }) {
  const { lang: language, english } = useAccountLanguage();
  return (
    <StoreSurface>
      <div className={styles.container}>
        <SectionHeader
          as="h1" title={english ? 'Frequently asked questions' : 'الأسئلة الشائعة'} />
        <div className={styles.list}>
          {faqs.map(({ question, answer }) => (
            <FAQItem key={question.en} question={question[language]} answer={answer[language]} />
          ))}
          <FAQItem
            question={english ? 'Can I return an online order inside Syria?' : 'هل يمكنني إرجاع طلب من الموقع داخل سوريا؟'}
            answer={english ? (
              <>If you change your mind, you have 3 days from delivery to bring the unused product in its original condition with all its parts to any branch. If accepted, the branch refunds the product price in cash. Shipping is not refunded. There is no direct exchange. See our <PolicyLink page="return" onNavigate={onNavigate}>Return Policy</PolicyLink> for cancellations, refusals at the door and returns outside Syria.</>
            ) : (
              <>إذا غيّرت رأيك، لديك 3 أيام من يوم الاستلام لإحضار المنتج غير مستعمل وبحالته الأصلية مع كل ملحقاته إلى أي فرع. عند القبول تسترد ثمنه نقداً دون تكلفة الشحن. لا يوجد استبدال مباشر. راجع <PolicyLink page="return" onNavigate={onNavigate}>سياسة الإرجاع</PolicyLink> لمعرفة شروط الإلغاء والرفض عند الباب والإرجاع خارج سوريا.</>
            )}
          />
          <FAQItem
            question={english ? 'What if there is a store error or shipping damage inside Syria?' : 'ماذا أفعل عند وجود خطأ من المتجر أو تلف أثناء الشحن داخل سوريا؟'}
            answer={english ? (
              <>Send photos through <PolicyLink page="contact" onNavigate={onNavigate}>Contact us</PolicyLink> within 3 days of delivery. If confirmed, bring the product to any branch for a full refund of its price. We refund shipping once, only if you return the entire order because of the error or damage.</>
            ) : (
              <>أرسل صوراً عبر صفحة «<PolicyLink page="contact" onNavigate={onNavigate}>تواصل معنا</PolicyLink>» خلال 3 أيام من يوم الاستلام. إذا ثبت الخطأ أو التلف، أحضر المنتج إلى أي فرع لاسترداد ثمنه كاملاً. نردّ تكلفة الشحن مرة واحدة فقط عند إرجاع الطلب كاملاً بسبب الخطأ أو التلف.</>
            )}
          />
        </div>
      </div>
    </StoreSurface>
  );
}

export default FAQPage;
