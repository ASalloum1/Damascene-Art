import type { Made } from '../picture/types';

// The scene editor hands a finished scene over through this tab's storage. It is read when the custom order form opens and forgotten then.
const URL_KEY = 'damascene.scene.referenceImageUrl', ID_KEY = 'damascene.scene.referenceImageId', PROMPT_KEY = 'damascene.scene.referenceImagePrompt';
export type Scene = { url: string; prompt: string };

export function handOverScene(id: number, { url, prompt }: Scene) {
  try { for (const [key, value] of [[URL_KEY, url], [ID_KEY, String(id)], [PROMPT_KEY, prompt]]) sessionStorage.setItem(key, value); } catch { /* storage is off: the form opens without the scene */ }
}
export function sceneHandedOver(): Scene | null {
  try {
    const url = sessionStorage.getItem(URL_KEY);
    return url && sessionStorage.getItem(ID_KEY) ? { url, prompt: (sessionStorage.getItem(PROMPT_KEY) ?? '').trim() } : null;
  } catch { return null; }
}
export function forgetScene() { for (const key of [URL_KEY, ID_KEY, PROMPT_KEY, WISH_KEY]) try { sessionStorage.removeItem(key); } catch { /* storage is off: nothing was handed over */ } }

// The assistant hands over a wish in the same way: the product, the customer's words and the picture that was made of them.
const WISH_KEY = 'damascene.picture.wish';
export function handOverWish(picture: Made) { try { sessionStorage.setItem(WISH_KEY, JSON.stringify(picture)); } catch { /* storage is off: the form opens with the product alone */ } }
export function wishHandedOver(): Made | null { try { return JSON.parse(sessionStorage.getItem(WISH_KEY) ?? 'null') as Made | null; } catch { return null; } }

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
