import { MAX_AI_PHOTO_BYTES } from '@shared/aiPhoto.mjs';
import { ApiError, refusedField } from '../lib/answer';
import { api, photo, toPiece, type Piece } from '../lib/api';
import { customerKeepalive } from '../lib/customer';
import type { Lang } from '../lib/lang';
import { SCENE, SCENE_ERRORS } from './words';

/** A scene the server made for this customer. `address` is signed, so its query stays. */
export type Scene = { id: number; address: string; prompt: string };
/** The photo the scene is made from: a file of the customer, or a product of the shop. */
export type Source = { file: File } | { piece: Piece };

export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
/** The most characters of a description. */
export const MOST = 1000;
/** The characters of a description as the server counts them: without the empty space around it, and a new line as two. */
export const lengthOf = (text: string) => text.trim().replace(/\n/g, '  ').length;

/** What is wrong with a photo, before it is sent. The server has the same rules. */
export function photoProblem(file: File): 'photoType' | 'photoSize' | null {
  if (!PHOTO_TYPES.split(',').includes(file.type)) return 'photoType';
  return file.size > MAX_AI_PHOTO_BYTES ? 'photoSize' : null;
}

const here = (address: string) => { const { pathname, search } = new URL(address, location.origin); return `${pathname}${search}`; };

/** Every product the shop shows, the sold-out ones too. */
export const catalogue = () => api<{ data: { products: Parameters<typeof toPiece>[0][] } }>('/customers/products').then(({ data }) => data.products.map(toPiece));

/** The last scenes of the customer, the newest first. The server keeps three. */
export const lastScenes = () => api<{ edits?: { id: number; image_url: string | null; prompt: string | null }[] }>('/customers/scene/customer-edits')
  .then(({ edits = [] }) => edits.flatMap(({ id, image_url, prompt }): Scene[] => (image_url ? [{ id, address: here(image_url), prompt: prompt ?? '' }] : [])));

/** The first photo of a product, as the file the server wants. */
export async function pieceImage(id: number, signal: AbortSignal): Promise<Blob> {
  const { data: { product } } = await api<{ data: { product: { image?: string | null; images?: string[] } } }>('/customers/products/details', { method: 'POST', body: { product_id: id }, signal });
  const address = product.images?.[0] ?? product.image;
  if (!address) throw new Error('The product has no photo.');
  const answer = await fetch(photo(address), { signal });
  if (!answer.ok) throw new Error(`The photo of the product answered ${answer.status}.`);
  return answer.blob();
}

export async function makeScene(source: Source, image: Blob, prompt: string, signal: AbortSignal): Promise<Scene> {
  const form = new FormData();
  form.append('image', image);
  form.append('prompt', prompt);
  form.append('source_type', 'piece' in source ? 'catalog' : 'upload');
  if ('piece' in source) form.append('source_product_id', String(source.piece.id));
  const { id, image_url } = await api<{ id: number; image_url?: string }>('/customers/scene/customer-edit', { method: 'POST', form, signal });
  if (!image_url) throw new Error('The answer has no scene.');
  return { id, address: here(image_url), prompt };
}

/** Tells the server that the scene goes into an order. It is sent while the page changes, so nobody waits for its answer. */
export const markUsed = ({ id }: Scene) => { customerKeepalive(`/api/customers/scene/customer-edit/${id}/used-in-order`)?.catch(() => { /* only a count for the shop */ }); };

const ENDS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Saves the scene as a file on the customer's device. Fails when the picture does not arrive. */
export async function saveScene({ id, address }: Scene) {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`The scene answered ${answer.status}.`);
  const blob = await answer.blob(), file = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: file, download: `damascene-scene-${id}.${ENDS[blob.type] ?? 'jpg'}` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(file), 1500);
}

const BY_STATUS: Record<number, string> = { 401: 'unauthenticated', 403: 'forbidden_actor', 413: 'payload_too_large', 422: 'validation', 429: 'rate_limited' };

/** Why a scene could not be made, in the customer's language. */
export function sceneError(error: unknown, lang: Lang): string {
  const says = (name: string) => (SCENE_ERRORS[name] ?? SCENE_ERRORS.unknown)[lang === 'ar' ? 0 : 1];
  if (!(error instanceof ApiError)) return says('unknown');
  const code = error.code && error.code in SCENE_ERRORS ? error.code : BY_STATUS[error.status] ?? 'unknown';
  // Both limits, 5 a minute and 30 a day, answer with the same code. Only the time to wait tells them apart.
  if (code === 'rate_limited') return says((error.wait ?? 0) > 3600 ? 'today_used_up' : code);
  const field = refusedField(error, ['image', 'prompt', 'source_product_id']);
  return field === 'image' ? says('photo_refused') : field === 'prompt' ? SCENE[lang].descriptionMissing : field ? SCENE[lang].productGone : says(code);
}
