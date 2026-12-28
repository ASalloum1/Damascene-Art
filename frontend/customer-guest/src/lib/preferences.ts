// The language and the theme a customer chose, under the names the shop has always kept them. Both are only preferences.
export const LANGUAGE = 'damascene.auth.customer.language.v1';
export const THEME = 'damascene.auth.customer.theme.v1';

export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private window: the choice lasts for this visit */ }
}
export function recall(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
