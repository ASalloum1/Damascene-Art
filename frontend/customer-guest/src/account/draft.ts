import { customerSession } from '../lib/customer';

// What a customer typed and did not send yet. Another page and back, or a reload, does not lose it, and another customer
// never sees it. It goes with the tab. Never for a password.
const drafts = new Map<string, unknown>();
const place = (name: string) => { const { user } = customerSession(); return user && `damascene.draft.v1.${user.id}.${name}`; };

export function keptDraft<T>(name: string): T | null {
  const key = place(name);
  if (!key) return null;
  if (drafts.has(key)) return drafts.get(key) as T;
  try { return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
/** A photo stays while the page is open. A reload keeps only the words. */
export function keepDraft(name: string, draft: unknown) {
  const key = place(name);
  if (!key) return;
  drafts.set(key, draft);
  try { sessionStorage.setItem(key, JSON.stringify(draft, (_, value: unknown) => (value instanceof File ? null : value))); } catch { /* without storage only a reload loses it */ }
}
export function forgetDraft(name: string) {
  const key = place(name);
  if (!key) return;
  drafts.delete(key);
  try { sessionStorage.removeItem(key); } catch { /* nothing was kept there */ }
}
