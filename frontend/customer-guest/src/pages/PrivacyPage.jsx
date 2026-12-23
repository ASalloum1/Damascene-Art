import { Lock, Shield, Cookie, FileText } from 'lucide-react';
import { useAccountLanguage } from './customerAccount/format.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { StoreSurface } from '../components/StoreSurface.jsx';
import { PolicySection } from '../components/PolicySection.jsx';
import styles from './PrivacyPage.module.css';

const sections = [
  {
    icon: Lock,
    title: { ar: 'جمع البيانات', en: 'Data we collect' },
    description: {
      ar: 'نستخدم الاسم والبريد الإلكتروني ورقم الهاتف والعنوان لإدارة حسابك ومعالجة طلباتك وتوصيلها. وإذا دخلت عبر Google، نأخذ منه فقط اسمك وبريدك الإلكتروني وصورتك، والرقم الذي يميّز به حسابك لنعرفه عندما تدخل مرة أخرى.',
      en: 'We use your name, email address, phone number and address to manage your account and process and deliver your orders. If you sign in with Google, we take only your name, email address and picture from it, and the number that Google gives your account, so that we know it the next time.',
    },
  },
  {
    icon: Shield,
    title: { ar: 'حماية البيانات', en: 'Protecting your data' },
    description: {
      ar: 'لا نشارك معلوماتك مع أطراف ثالثة.',
      en: 'We do not share your information with third parties.',
    },
  },
  {
    icon: Cookie,
    title: { ar: 'ملفات الكوكيز', en: 'Cookies' },
    description: {
      ar: 'نستخدم الكوكيز لتحسين تجربة التصفح وتذكر تفضيلاتك.',
      en: 'We use cookies to improve your browsing experience and remember your preferences.',
    },
  },
  {
    icon: FileText,
    title: { ar: 'شروط الاستخدام', en: 'Terms of use' },
    description: {
      ar: 'باستخدام الموقع فإنك توافق على شروطنا. جميع المنتجات محمية بحقوق الملكية الفكرية.',
      en: 'By using this site, you agree to our terms. All products are protected by intellectual property rights.',
    },
  },
];

export function PrivacyPage() {
  const { lang: language, english } = useAccountLanguage();
  return (
    <StoreSurface>
      <div className={styles.container}>
        <SectionHeader as="h1" title={english ? 'Privacy Policy and Terms' : 'سياسة الخصوصية والشروط'} />
        <div className={styles.card}>
          {sections.map(({ icon, title, description }) => (
            <PolicySection key={title.en} icon={icon} title={title[language]} description={description[language]} />
          ))}
        </div>
      </div>
    </StoreSurface>
  );
}

export default PrivacyPage;
