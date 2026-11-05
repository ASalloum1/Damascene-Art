import { createContext, useContext } from 'react';

// Kept apart from ApiProvider.jsx so that file exports only components,
// which React Fast Refresh needs to hot-reload it without a full page reload.
export const ApiContext = createContext(null);

export function useApi() {
  const context = useContext(ApiContext);
  if (!context) {
    throw new Error('useApi must be used within ApiProvider');
  }
  return context;
}
