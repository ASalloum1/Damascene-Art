import { Gem } from 'lucide-react';
import { Button } from '../components/Button.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './NotFoundPage.module.css';

export function NotFoundPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

  return (
    <section
      className={`${styles.surface} auth-theme-surface`}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      data-auth-theme={preferences.theme}
    >
      <div className={styles.container}>
        <p className={styles.code} aria-hidden="true">404</p>
        <EmptyState
          icon={Gem}
          title={english ? 'Page not found' : 'لم نعثر على هذا الأثر'}
          description={
            english
              ? 'We could not find the page you requested. Return home or browse the storefront.'
              : 'يبدو أن هذه الصفحة قد توارت خلف أروقة دمشق القديمة، أو أنها قصة لم تُحكَ بعد في سجلاتنا.'
          }
        />
        <div className={styles.actions}>
          <Button variant="primary" onClick={() => onNavigate?.('home')}>
            {english ? 'Back to home' : 'العودة إلى الرئيسية'}
          </Button>
          <Button variant="outline" onClick={() => onNavigate?.('shop')}>
            {english ? 'Browse shop' : 'تصفّح المتجر'}
          </Button>
        </div>
      </div>
    </section>
  );
}

export default NotFoundPage;
