import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { readAuthPreferences, writeAuthPreference } from './authPreferences.mjs';
import { showPreferences } from './pagePreferences.mjs';
import { AuthPreferencesContext, useAuthPreferences } from './authPreferencesContext.js';
import './AuthPreferences.css';

export function AuthPreferencesProvider({ scope, children }) {
  const [preferences, setPreferences] = useState(() => readAuthPreferences(scope));
  // Before the paint, so a page never shows in the other theme or direction first.
  useLayoutEffect(() => showPreferences(scope, preferences), [scope, preferences]);
  const setPreference = useCallback((preference, value) => {
    const savedValue = writeAuthPreference(scope, preference, value);
    setPreferences((current) => ({ ...current, [preference]: savedValue }));
  }, [scope]);
  const value = useMemo(() => ({ preferences, setPreference }), [preferences, setPreference]);

  return <AuthPreferencesContext.Provider value={value}>{children}</AuthPreferencesContext.Provider>;
}

export function AuthPreferenceControls() {
  const { preferences, setPreference } = useAuthPreferences();
  const english = preferences.language === 'en';

  return (
    <div className="auth-preferences" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <label className="auth-preferences__field">
        <span>{english ? 'Language' : 'اللغة'}</span>
        <select
          aria-label={english ? 'Language' : 'اللغة'}
          value={preferences.language}
          onChange={(event) => setPreference('language', event.target.value)}
        >
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </label>
      <label className="auth-preferences__field">
        <span>{english ? 'Appearance' : 'المظهر'}</span>
        <select
          aria-label={english ? 'Appearance' : 'المظهر'}
          value={preferences.theme}
          onChange={(event) => setPreference('theme', event.target.value)}
        >
          <option value="system">{english ? 'System' : 'النظام'}</option>
          <option value="light">{english ? 'Light' : 'فاتح'}</option>
          <option value="dark">{english ? 'Dark' : 'داكن'}</option>
        </select>
      </label>
    </div>
  );
}
