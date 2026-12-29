import { MAX_AI_PHOTO_BYTES } from '@shared/aiPhoto.mjs';
import { ApiError, refusedField } from '../lib/answer';
import { api, toPiece, type Piece } from '../lib/api';
import { customerKeepalive } from '../lib/customer';
import type { Lang } from '../lib/lang';
import type { Draft } from './draft';
import { dayIsFull, SCENE, SCENE_ERRORS, type SceneWords } from './words';

/** A scene the server made for this customer. `address` is signed, so its query stays. `product`: the one it shows, null when nobody knows. */
export type Scene = { id: number; address: string; prompt: string; product: number | null };
/** What is wrong with each of the three things a scene is made from: the name of its words, so that it follows a change of language. */
export type Wrong = { [slot in 'product' | 'place' | 'description']?: Sentence };
type Sentence = { [name in keyof SceneWords]: SceneWords[name] extends string ? name : never }[keyof SceneWords];

export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
/** The most characters of a description. */
export const MOST = 1000;
/** The characters of a description as the server counts them: without the empty space around it, and a new line as two. */
export const lengthOf = (text: string) => text.trim().replace(/\n/g, '  ').length;

/** What is wrong with a photo of the place, before it is sent. The server has the same rules. */
export function photoProblem(file: File): 'photoType' | 'photoSize' | null {
  if (!PHOTO_TYPES.split(',').includes(file.type)) return 'photoType';
  return file.size > MAX_AI_PHOTO_BYTES ? 'photoSize' : null;
}

/** What must be there or be changed before a scene can be made: a product and a photo of the place. The text may be empty. */
export const missing = ({ piece, place, description }: Draft): Wrong => ({
  ...(!piece && { product: 'productMissing' }), ...(!place && { place: 'placeMissing' }), ...(lengthOf(description) > MOST && { description: 'descriptionTooLong' }),
});

const here = (address: string) => { const { pathname, search } = new URL(address, location.origin); return `${pathname}${search}`; };

/** Every product the shop shows, the sold-out ones too. */
export const catalogue = () => api<{ data: { products: Parameters<typeof toPiece>[0][] } }>('/customers/products').then(({ data }) => data.products.map(toPiece));

/** The pictures of the day are used up: how many they are, and the minutes until the next one is possible. */
export type DayFull = { limit: number; minutes: number };
type Allowance = { daily_limit: number; remaining: number; resets_at: string | null };
const fullOf = (left: Allowance | null | undefined): DayFull | null => (left && left.remaining < 1 && left.resets_at ? { limit: left.daily_limit, minutes: Math.ceil((Date.parse(left.resets_at) - Date.now()) / 60_000) } : null);
/** Whether a request was refused for the limit of the day. The limit of the minute says nothing about the day. */
export const dayFull = (error: unknown) => (error instanceof ApiError && error.status === 429 ? fullOf(error.body.allowance as Allowance | undefined) : null);
export const fullText = ({ limit, minutes }: DayFull, lang: Lang) => dayIsFull(limit, minutes, lang);

export type LastScenes = { all: Scene[]; full: DayFull | null; /** How many the day still has, when the server says it. */ left: number | null };
/** The last three pictures of the customer, the newest first, and what the day still has. `query` chooses their purpose and product. */
export const picturesOf = (query: string) => api<{ edits?: { id: number; image_url: string | null; prompt: string | null; product_id?: number | null }[]; allowance?: Allowance }>(`/customers/scene/customer-edits${query}`)
  .then(({ edits = [], allowance }): LastScenes => ({ all: edits.flatMap(({ id, image_url, prompt, product_id }): Scene[] => (image_url ? [{ id, address: here(image_url), prompt: prompt ?? '', product: product_id ?? null }] : [])), full: fullOf(allowance), left: allowance?.remaining ?? null }));
/** Those of the customer's rooms. */
export const lastScenes = () => picturesOf('');

/** The server takes the product's own photo by its number. The photo of the place goes with the request and is kept nowhere. */
export async function makeScene({ id: product }: Pick<Piece, 'id'>, place: File, description: string, signal?: AbortSignal): Promise<Scene> {
  const form = new FormData(), prompt = description.trim();
  form.append('source_type', 'catalog');
  form.append('source_product_id', String(product));
  form.append('place', place);
  form.append('prompt', prompt);
  const { id, image_url } = await api<{ id: number; image_url?: string }>('/customers/scene/customer-edit', { method: 'POST', form, signal });
  if (!image_url) throw new Error('The answer has no scene.');
  return { id, address: here(image_url), prompt, product };
}

/** A scene is called by the customer's words. Without any it has a name of its own. */
export const sceneName = ({ prompt }: Pick<Scene, 'prompt'>, lang: Lang) => prompt.trim() || SCENE[lang].scene;

/** Tells the server that the scene goes into an order. It is sent while the page changes, so nobody waits for its answer. */
export const markUsed = ({ id }: Pick<Scene, 'id'>) => { customerKeepalive(`/api/customers/scene/customer-edit/${id}/used-in-order`)?.catch(() => { /* only a count for the shop */ }); };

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

/** The slot that a refused request is about, and what is said there. Null when it is about none of them: `sceneError` words it. */
export function refusedAt(error: unknown): Wrong | null {
  if (error instanceof ApiError && error.status === 413) return { place: 'photoSize' };
  const field = refusedField(error, ['source_product_id', 'place', 'prompt']);
  return field === 'source_product_id' ? { product: 'productRefused' } : field === 'place' ? { place: 'placeRefused' } : field ? { description: 'descriptionTooLong' } : null;
}

const BY_STATUS: Record<number, string> = { 401: 'unauthenticated', 403: 'forbidden_actor', 422: 'validation', 429: 'rate_limited' };

/** Why a scene could not be made, in the customer's language. */
export function sceneError(error: unknown, lang: Lang): string {
  const says = (name: string) => (SCENE_ERRORS[name] ?? SCENE_ERRORS.unknown)[lang === 'ar' ? 0 : 1];
  if (!(error instanceof ApiError)) return says(error instanceof TypeError ? 'lost' : 'unknown');
  const full = dayFull(error);
  if (full) return fullText(full, lang);
  return says(error.code && error.code in SCENE_ERRORS ? error.code : BY_STATUS[error.status] ?? 'unknown');
}
