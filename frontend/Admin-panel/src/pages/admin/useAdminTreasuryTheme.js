import { useEffect } from 'react';

// The treasury page and dialogs read their tokens from body[data-admin-theme] because the
// dialogs are portalled into body. Any page that renders them must publish the theme there.
export function useAdminTreasuryTheme(theme) {
  useEffect(() => {
    const body = document.body;
    const previous = body.dataset.adminTheme;
    body.dataset.adminTheme = theme;
    return () => {
      if (previous === undefined) delete body.dataset.adminTheme;
      else body.dataset.adminTheme = previous;
    };
  }, [theme]);
}
