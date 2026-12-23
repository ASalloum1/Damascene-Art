import StaffRouteStatus from '../../../shared/StaffRouteStatus.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './NotFoundPage.module.css';

export function NotFoundPage({ onNavigate }) {
  const { preferences: { language, theme } } = useAuthPreferences();

  return (
    <div
      className={`${styles.surface} auth-theme-surface`}
      lang={language}
      dir={language === 'en' ? 'ltr' : 'rtl'}
      data-auth-theme={theme}
      data-staff-theme={theme}
    >
      <StaffRouteStatus headingAs="h1" language={language} onGoHome={() => onNavigate('home')} />
    </div>
  );
}

export default NotFoundPage;
