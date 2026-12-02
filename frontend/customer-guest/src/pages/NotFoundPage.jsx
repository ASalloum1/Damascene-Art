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
      <div className={`${styles.container} auth-theme-card`}>
        <p className={styles.code} aria-hidden="true">404</p>
        <EmptyState
          icon={Gem}
          title={english ? 'Page not found' : 'الصفحة غير موجودة'}
          description={
            english
              ? 'We could not find the page you requested. Return home or browse the storefront.'
              : 'لم نعثر على الصفحة المطلوبة، يمكنك العودة إلى الرئيسية أو تصفّح المتجر.'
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
