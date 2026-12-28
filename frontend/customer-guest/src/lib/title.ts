import { useEffect } from 'react';

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} | Damascene Art`; return () => { document.title = 'Damascene Art'; }; }, [title]);
}
