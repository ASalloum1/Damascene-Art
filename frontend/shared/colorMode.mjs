// The resolved mode, 'light' or 'dark', on <html data-color-mode>. shared/palette.css reads it.
const chosen = new Map();
const device = globalThis.matchMedia?.('(prefers-color-scheme: dark)');

function paint() {
  // The staff sign-in page sits inside the storefront's provider and keeps the staff choice.
  const theme = chosen.get('staff') ?? chosen.get('customer');
  if (!theme) return;
  const dark = theme === 'dark' || (theme === 'system' && Boolean(device?.matches));
  document.documentElement.dataset.colorMode = dark ? 'dark' : 'light';
}

device?.addEventListener('change', paint);

export function showColorMode(scope, theme) {
  chosen.set(scope, theme);
  paint();
  return () => {
    chosen.delete(scope);
    paint();
  };
}
