import { useEffect } from 'react';
import { useToast } from '../../../components/toastContext.js';

/** Present only the latest form notice, and clear it when leaving the form. */
export function AuthNotice({ lang, error, errors, hint }) {
  const { showToast, dismissToast } = useToast();
  const message = error ? errors[error.code] : hint;

  useEffect(() => {
    if (!message) return;
    const id = showToast({
      message, type: error ? 'error' : 'info', lang,
      dismissLabel: lang === 'en' ? 'Close notification' : 'إغلاق الإشعار',
    });
    return () => dismissToast(id);
  }, [message, error, lang, showToast, dismissToast]);

  return null;
}
