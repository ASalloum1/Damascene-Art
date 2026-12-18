import { Lock, Shield, Cookie, FileText } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { PolicySection } from '../components/PolicySection.jsx';
import styles from './PrivacyPage.module.css';

const sections = [
  {
    icon: Lock,
    title: { ar: 'جمع البيانات', en: 'Data we collect' },
    description: {
      ar: 'نستخدم الاسم والبريد الإلكتروني ورقم الهاتف والعنوان لإدارة حسابك ومعالجة طلباتك وتوصيلها.',
      en: 'We use your name, email address, phone number and address to manage your account and process and deliver your orders.',
    },
  },
  {
    icon: Shield,
    title: { ar: 'حماية البيانات', en: 'Protecting your data' },
    description: {
      ar: 'يتطلب عرض عناوينك المحفوظة وتفاصيل طلباتك تسجيل الدخول إلى حسابك.',
      en: 'You need to sign in to your account to view your saved addresses and order details.',
    },
  },
  {
    icon: Cookie,
    title: { ar: 'ملفات تعريف الارتباط', en: 'Cookies' },
    description: {
      ar: 'نستخدم ملفات تعريف الارتباط لإدارة جلسة تسجيل الدخول. يحفظ متصفّحك تفضيلات اللغة والمظهر.',
      en: 'We use cookies to manage your sign-in session. Your browser saves your language and appearance preferences.',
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
  const { preferences: { language } } = useAuthPreferences();
  const english = language === 'en';
  return (
    <div className={styles.container} dir={english ? 'ltr' : 'rtl'}>
      <SectionHeader title={english ? 'Privacy Policy and Terms' : 'سياسة الخصوصية والشروط'} />
      <div className={styles.card}>
        {sections.map(({ icon, title, description }) => (
          <PolicySection key={title.en} icon={icon} title={title[language]} description={description[language]} />
        ))}
      </div>
    </div>
  );
}

export default PrivacyPage;
