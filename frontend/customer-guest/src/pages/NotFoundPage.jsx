import { FileQuestion, Home } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './NotFoundPage.module.css';

export function NotFoundPage({ onNavigate }) {
  const { preferences: { language, theme } } = useAuthPreferences();
  const english = language === 'en';

  return (
    <div className={`${styles.surface} auth-theme-surface`} lang={language} dir={english ? 'ltr' : 'rtl'} data-auth-theme={theme}>
      <section className={styles.status} aria-labelledby="route-status-heading" data-route-status="404">
        <div className={styles.card}>
          <div className={styles.icon} aria-hidden="true">
            <FileQuestion size={28} strokeWidth={1.8} />
          </div>
          <span className={styles.code}><bdi dir="ltr">404</bdi></span>
          <h1 id="route-status-heading">{english ? 'Page not found' : 'الصفحة غير موجودة'}</h1>
          <p>{english ? 'The page you requested does not exist or has been moved.' : 'الرابط الذي طلبته غير معرّف أو لم يعد متاحاً.'}</p>
          <button type="button" onClick={() => onNavigate('home')}>
            <Home size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>{english ? 'Return to Home' : 'العودة إلى الرئيسية'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}

export default NotFoundPage;
