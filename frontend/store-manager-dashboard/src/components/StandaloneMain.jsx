import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';

// Session rechecks can leave the dashboard mounted but inert, with its own #main-content.
export default function StandaloneMain({ children, ...props }) {
  const { preferences: { language } } = useAuthPreferences();
  return (
    <>
      <a className="skip-link" href="#standalone-content" lang={language} dir={language === 'en' ? 'ltr' : 'rtl'}>
        {language === 'en' ? 'Skip to content' : 'تخطّ إلى المحتوى'}
      </a>
      <main id="standalone-content" tabIndex={-1} {...props}>{children}</main>
    </>
  );
}
