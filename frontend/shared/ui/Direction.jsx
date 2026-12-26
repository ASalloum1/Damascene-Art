import { DirectionProvider } from '@base-ui/react/direction-provider';
import { useAuthPreferences } from '../authPreferencesContext.js';

/** Tells the library's menus, tabs and popovers which way the interface reads. Once, around a staff app. */
export default function Direction({ children }) {
  const { preferences } = useAuthPreferences();
  return <DirectionProvider direction={preferences.language === 'en' ? 'ltr' : 'rtl'}>{children}</DirectionProvider>;
}
