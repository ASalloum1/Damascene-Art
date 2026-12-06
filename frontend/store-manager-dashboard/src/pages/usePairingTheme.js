import { useEffect } from 'react';

export function usePairingTheme(theme) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const previous = document.body.dataset.theme;
    const apply = () => { document.body.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme; };
    apply();
    media.addEventListener('change', apply);
    return () => {
      media.removeEventListener('change', apply);
      if (previous === undefined) delete document.body.dataset.theme;
      else document.body.dataset.theme = previous;
    };
  }, [theme]);
}
