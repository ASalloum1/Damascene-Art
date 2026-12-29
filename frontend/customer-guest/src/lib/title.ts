import { useEffect } from 'react';

/** `null`: a part of the page that is shown instead sets the title. */
export function useTitle(title: string | null) {
  useEffect(() => { if (title === null) return; document.title = `${title} | Damascene Art`; return () => { document.title = 'Damascene Art'; }; }, [title]);
}
