import { customerSession } from '../lib/customer';
import type { Made } from '../picture/types';

// The picture of a product in the customer's room goes into an order of that product through this tab's storage. It is read when the form opens and forgotten then.
const SCENE_KEY = 'damascene.scene.picture';
export type Scene = { address: string; product: number };

// Navigation can be interrupted before the form consumes the picture.
function leave(key: string, picture: Scene) {
  const owner = customerSession().user?.id;
  if (owner == null) return;
  try { sessionStorage.setItem(key, JSON.stringify({ owner, picture })); } catch { /* the form opens without the picture */ }
}
function read<T extends Scene>(key: string): T | null {
  const owner = customerSession().user?.id;
  if (owner == null) return null;
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { owner: number; picture: T } | null;
    return kept?.owner === owner ? kept.picture : null;
  } catch { return null; }
}
export function handOverScene({ address, product }: Scene) { leave(SCENE_KEY, { address, product }); }
export const sceneHandedOver = () => read<Scene>(SCENE_KEY);
export function forgetScene() { for (const key of [SCENE_KEY, WISH_KEY]) try { sessionStorage.removeItem(key); } catch { /* storage is off: nothing was handed over */ } }

// The assistant hands over a wish in the same way: the product, the customer's words and the picture that was made of them.
const WISH_KEY = 'damascene.picture.wish';
export const handOverWish = (picture: Made) => leave(WISH_KEY, picture);
export const wishHandedOver = () => read<Made>(WISH_KEY);

/** A picture of the server as a file the customer can send or take off. The address may be signed, so its query stays. Null when it is no picture. */
export async function pictureFile(address: string, signal: AbortSignal | undefined, name: string): Promise<File | null> {
  const { pathname, search } = new URL(address, location.origin);
  const answer = await fetch(`${pathname}${search}`, { signal });
  if (!answer.ok || !answer.headers.get('content-type')?.startsWith('image/')) return null;
  const blob = await answer.blob();
  if (!blob.size) return null;
  const own = pathname.split('/').pop() || name;
  return new File([blob], own.includes('.') ? own : `${own}.jpg`, { type: blob.type });
}
