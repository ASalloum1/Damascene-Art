import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { resolveEffectiveTheme } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import wb from '../../../../shared/DailyWorkbench.module.css';
import styles from './ManagementPrototype.module.css';

const media = window.matchMedia('(prefers-color-scheme: dark)');
function subscribe(listener) {
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

function currentVariant() {
  const value = new URLSearchParams(location.search).get('variant');
  return ['a', 'b', 'c'].includes(value) ? value : null;
}

// Compare the current layout, comparison table and split view on /users and /stores.
export function useManagementPrototype(originalClass, defaultVariant) {
  const { preferences } = useAuthPreferences();
  const lang = preferences.language;
  const en = lang === 'en';
  const dark = useSyncExternalStore(subscribe, () => media.matches);
  const theme = resolveEffectiveTheme(preferences.theme, dark);
  const [previewVariant, setVariant] = useState(currentVariant);
  const variant = previewVariant ?? defaultVariant;
  const original = variant === 'a';
  const scope = [wb.workbench, styles.surface, original ? styles.original : styles.redesign].join(' ');

  useEffect(() => {
    const sync = () => setVariant(currentVariant());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  function cycle(step) {
    const keys = ['a', 'b', 'c'];
    const next = keys[(keys.indexOf(variant) + step + keys.length) % keys.length];
    const url = new URL(location.href);
    url.searchParams.set('variant', next);
    history.replaceState(history.state, '', url);
    setVariant(next);
  }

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
    switcher: import.meta.env.DEV && previewVariant ? { variant, cycle, en } : null,
  };
}
