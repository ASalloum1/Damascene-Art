// The reader's language and theme on <html>: lang, dir and data-color-mode ('light' or 'dark'),
// which shared/palette.css reads. Each app's index.html sets the mode for the first paint.
const chosen = new Map();
const device = globalThis.matchMedia?.('(prefers-color-scheme: dark)');

function apply() {
  // The staff sign-in page sits inside the storefront's provider and keeps the staff choice.
  const preferences = chosen.get('staff') ?? chosen.get('customer');
  if (!preferences) return;
  const { language, theme } = preferences;
  const root = document.documentElement;
  root.lang = language;
  root.dir = language === 'en' ? 'ltr' : 'rtl';
  root.dataset.colorMode = theme === 'dark' || (theme === 'system' && device?.matches) ? 'dark' : 'light';
}

device?.addEventListener('change', apply);

export function showPreferences(scope, preferences) {
  chosen.set(scope, preferences);
  apply();
  return () => {
    chosen.delete(scope);
    apply();
  };
}
