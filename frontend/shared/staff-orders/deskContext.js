import { createContext, useContext } from 'react';

export const DeskContext = createContext(null);

export function useDesk() {
  const value = useContext(DeskContext);
  if (!value) throw new Error('useDesk needs a staff order workspace');
  return value;
}
