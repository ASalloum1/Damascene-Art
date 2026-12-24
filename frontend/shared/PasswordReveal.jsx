import { Eye, EyeOff } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import styles from './PasswordReveal.module.css';

/** The eye inside a password field: shows what was typed, or hides it again. */
export default function PasswordReveal({ shown, onToggle }) {
  const { preferences: { language } } = useAuthPreferences();
  const label = language === 'en'
    ? (shown ? 'Hide characters' : 'Reveal characters')
    : (shown ? 'إخفاء الأحرف' : 'إظهار الأحرف');
  return (
    <button type="button" className={styles.button} onClick={onToggle} aria-label={label}>
      {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
    </button>
  );
}
