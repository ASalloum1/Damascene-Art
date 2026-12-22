import { useEffect } from 'react';
import { useToast } from '../../../components/toastContext.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';

/** Present only the latest form notice, and clear it when leaving the form. */
export function AuthNotice({ lang, error, errors, hint }) {
  const { showToast, dismissToast } = useToast();
  const message = error?.status
    ? apiErrorMessage({ status: error.status }, { lang, byStatus: { 429: errors.rate_limited }, fallback: errors.failed })
    : error ? errors[error.code] : hint;

  useEffect(() => {
    if (!message) return;
    const id = showToast({
      message, type: error ? 'error' : 'info', lang,
      duration: error?.code === 'taken' ? 8000 : undefined,
      dismissLabel: lang === 'en' ? 'Close' : 'إغلاق الإشعار',
    });
    return () => dismissToast(id);
  }, [message, error, lang, showToast, dismissToast]);

  return null;
}
