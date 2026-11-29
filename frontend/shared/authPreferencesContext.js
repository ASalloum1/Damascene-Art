import { createContext, useContext } from 'react';

export const AuthPreferencesContext = createContext(null);

export function useAuthPreferences() {
  const value = useContext(AuthPreferencesContext);
  if (!value) throw new Error('useAuthPreferences must be used within AuthPreferencesProvider');
  return value;
}
