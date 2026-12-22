import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import '../styles/smartSurface.css';

/**
 * A storefront page in the customer's language and theme: it sets `lang`, `dir` and the
 * surface whose tokens turn dark. A page's own classes go in `className`.
 */
export function StoreSurface({ className = '', children, ...rest }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  return (
    <div
      className={`smart-surface ${className}`.trim()}
      data-auth-theme={preferences.theme}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      {...rest}
    >
      {children}
    </div>
  );
}

export default StoreSurface;
