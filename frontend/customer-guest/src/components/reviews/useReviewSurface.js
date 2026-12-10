import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';

// Props for a review surface root: language, direction and the appearance
// preference that reviewsTheme.css remaps the tokens on.
export function useReviewSurface() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  return {
    english,
    surfaceProps: {
      className: 'reviews-surface',
      'data-auth-theme': preferences.theme,
      lang: english ? 'en' : 'ar',
      dir: english ? 'ltr' : 'rtl',
    },
  };
}

