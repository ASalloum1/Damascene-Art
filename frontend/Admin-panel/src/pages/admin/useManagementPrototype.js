import { useSyncExternalStore } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { resolveEffectiveTheme } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import wb from '../../../../shared/DailyWorkbench.module.css';
import styles from './ManagementPrototype.module.css';

const media = window.matchMedia('(prefers-color-scheme: dark)');
function subscribe(listener) {
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

// Staff preferences and the approved layout scope: /users shows C (the redesign), /stores shows A (the original cards) (#281).
export function useManagementPrototype(originalClass, variant) {
  const { preferences } = useAuthPreferences();
  const lang = preferences.language;
  const en = lang === 'en';
  const dark = useSyncExternalStore(subscribe, () => media.matches);
  const theme = resolveEffectiveTheme(preferences.theme, dark);
  const original = variant === 'a';
  const scope = [wb.workbench, styles.surface, original ? styles.original : styles.redesign].join(' ');

  return {
    en, lang, variant, original,
    pageProps: {
      className: original ? `${scope} ${originalClass}` : scope,
      'data-theme': theme,
      'data-management': variant,
      lang,
      dir: en ? 'ltr' : 'rtl',
    },
    dialogProps: {
      backdropClassName: [scope, styles.overlay].join(' '),
      backdropTheme: theme,
      closeLabel: en ? 'Close' : 'إغلاق',
      ...(original ? {} : { size: 'lg' }),
    },
  };
}
