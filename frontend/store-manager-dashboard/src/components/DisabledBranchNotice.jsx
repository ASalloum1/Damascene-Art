import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import controls from '../../../shared/ui/controls.module.css';

export default function DisabledBranchNotice() {
  const { preferences } = useAuthPreferences();
  return (
    <p role="alert" className={controls.error}>
      {preferences.language === 'en'
        ? 'This branch is disabled. Contact the Stores Manager.'
        : 'هذا الفرع معطّل. تواصل مع مدير المتاجر.'}
    </p>
  );
}
