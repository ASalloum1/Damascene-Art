import { BookOpen } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { PageHero } from '../components/PageHero.jsx';
import { outsideSyria } from './policyCopy.js';
import styles from './AboutPage.module.css';

export function AboutPage() {
  const { preferences: { language } } = useAuthPreferences();
  const english = language === 'en';
  return (
    <div dir={english ? 'ltr' : 'rtl'}>
      <PageHero
        title={english ? 'Our story' : 'رحلتنا'}
        subtitle={english ? 'The craft traditions of Damascus' : 'عبق دمشق وأصالة حِرَفها'}
        icon={BookOpen}
      />
      <div className={styles.container}>
        <div className={styles.card}>
          <h2 className={styles.heading}>{english ? 'Where we began' : 'بذور الإبداع'}</h2>
          <p className={styles.text} dir="auto">
            {english
              ? 'Our story began in the market lanes of Old Damascus, in workshops where artisans have passed their skills from one generation to the next. We believe each work carries a part of that history.'
              : 'انطلقت حكايتنا من نبض دمشق العتيقة، من أزقة أسواقها العبقة وورش المبدعين الذين توارثوا الفن جيلاً بعد جيل. نؤمن بأن كل مقتنىً يحمل في طياته روح حضارةٍ ضاربة في عمق التاريخ.'}
          </p>
          <h2 className={styles.heading}>{english ? 'Our aims' : 'تطلعاتنا'}</h2>
          <p className={styles.text} dir="auto">
            {english
              ? 'We share Damascene art with new audiences, preserve traditional techniques and support the livelihoods of Syrian artisans.'
              : 'نسعى إلى تعريف محبّي الفن بمنتجات دمشق، وصون تقاليد الصنعة ودعم الحرفيين السوريين ومصادر رزقهم.'}
          </p>
          <h2 className={styles.heading}>{english ? 'Ordering from outside Syria' : 'الطلب من خارج سوريا'}</h2>
          <p className={styles.text} dir="auto">{outsideSyria[language]}</p>
        </div>
      </div>
    </div>
  );
}

export default AboutPage;
