// PROTOTYPE ONLY (#250 round 2). Hooks and helpers the store header variants share.
import { useEffect } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { HEADER_COPY } from './headerCopy.js';

/** The header's language, words and appearance, with setters. */
export function useHeaderPreferences() {
  const { preferences, setPreference } = useAuthPreferences();
  const lang = preferences.language === 'en' ? 'en' : 'ar';
  const systemDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const dark = preferences.theme === 'dark' || (preferences.theme === 'system' && systemDark);
  return {
    lang,
    dir: lang === 'en' ? 'ltr' : 'rtl',
    t: HEADER_COPY[lang],
    theme: preferences.theme,
    dark,
    setTheme: (value) => setPreference('theme', value),
    toggleLanguage: () => setPreference('language', lang === 'en' ? 'ar' : 'en'),
    setLanguage: (value) => setPreference('language', value),
  };
}

/** Closes a popover on Escape or a click outside `ref`. */
export function useDismiss(ref, open, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onClose();
    };
    const onKey = (event) => {
      if (event.key === 'Escape') onClose({ restoreFocus: true });
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, ref]);
}

export function firstName(user) {
  return user?.first_name || String(user?.name ?? '').trim().split(/\s+/)[0] || '';
}
