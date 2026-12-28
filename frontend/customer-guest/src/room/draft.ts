import type { Piece } from '../lib/api';
import type { Scene } from './scenes';

/** `making`: since when the server works on a picture, and the newest one there was before it. `placeLost`: a reload took the photo of the place. */
export type Draft = { piece: Piece | null; place: File | null; placeLost: boolean; description: string; scene: Scene | null; making: { since: number; before: number; product: number; prompt: string } | null };
export const EMPTY: Draft = { piece: null, place: null, placeLost: false, description: '', scene: null, making: null };
/** The server may take this long for one picture. */
export const LONGEST = 180_000;

/** The draft as text. A photo cannot be kept: only that there was one. */
export const toKeep = ({ place, placeLost, ...rest }: Draft) => JSON.stringify({ ...rest, placeLost: placeLost || place !== null });
export function fromKept(text: string | null): Draft {
  let kept: unknown = null;
  try { kept = JSON.parse(text ?? 'null'); } catch { /* not ours: as if nothing was kept */ }
  if (typeof kept !== 'object' || !kept || Array.isArray(kept)) return EMPTY;
  return fresh({ ...EMPTY, ...kept as Partial<Draft>, place: null });
}
const fresh = (draft: Draft) => (draft.making && Date.now() - draft.making.since > LONGEST ? { ...draft, making: null } : draft);

/** What each customer chose and wrote, until this tab is closed: another page and back loses nothing, a reload only the photo. A phone can drop the page while the customer takes one. */
const drafts = new Map<number, Draft>();
const KEPT = 'damascene.scene.draft.v2.';
export function keepDraft(customer: number, draft: Draft) {
  drafts.set(customer, draft);
  try { sessionStorage.setItem(`${KEPT}${customer}`, toKeep(draft)); } catch { /* without storage a reload loses all of it */ }
}
export function draftOf(customer: number): Draft {
  const draft = drafts.get(customer);
  if (draft) return fresh(draft);
  try { return fromKept(sessionStorage.getItem(`${KEPT}${customer}`)); } catch { return EMPTY; }
}
