import { ApiError } from './answer';
import { customerFetch, customerSession, requireSameCustomer } from './customer';
export { ApiError };

type Options = {
  method?: string; body?: unknown; form?: FormData; signal?: AbortSignal;
  /** A request that needs no signed-in customer: its 401 says something about the request, not about the session. */
  guest?: boolean;
  /** A request the page makes by itself. It does not keep the session awake. */
  passive?: boolean;
};

/** What an answer says: `{}` when it is empty, null when it is not JSON (the page of a proxy). */
const read = (text: string) => { if (!text) return {}; try { return JSON.parse(text); } catch { return null; } };

/** Asks the server's API and gives its answer, or throws an ApiError, or the browser's own error when no whole answer came (answer.ts words both). */
export async function api<T>(path: string, { method = 'GET', body, form, signal, guest, passive }: Options = {}): Promise<T> {
  const headers: Record<string, string> = { 'Accept-Language': document.documentElement.lang };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (passive) headers['X-Portal-Activity'] = 'passive';
  const before = customerSession();
  const answer = await customerFetch(`/api${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)), signal }, { purpose: guest ? 'guest' : 'protected' });
  // An answer that breaks off on its way is like one that never came: that error goes on to the page, and never passes for an empty answer.
  const data = read(await answer.text());
  if (answer.ok && !data) throw new ApiError(502, null, 'The answer is not JSON', {});
  if (!answer.ok) throw new ApiError(answer.status, data?.code ?? data?.error_code ?? null, data?.message ?? answer.statusText, data ?? {}, Number(answer.headers.get('Retry-After')) || null);
  // Writes update the current customer's cart, profile and other private data directly.
  if (!guest && method !== 'GET') requireSameCustomer(before);
  return data as T;
}

export type Category = { id: number; name: string; english_name: string | null; products_count?: number };
/** `rate`: the average of the published reviews in the shop's lists, unrounded. One product asked for by itself (`shop.piece`) brings the number that staff typed instead: its page takes the average from `shop.reviews`. */
export type Piece = {
  id: number; name: string; english_name: string | null; details: string | null; details_en: string | null; images: string[];
  price: number; was: number | null; in_stock: boolean; rate: number | null; max_quantity: number; category: Category | null; created_at: string;
  /** What can be written on it: in shell or by laser, not in shell (copper and brass), or nothing (painted tile cannot be engraved). */
  lettering: 'any' | 'no_shell' | 'none';
};
type RawPiece = Omit<Piece, 'price' | 'was' | 'rate' | 'max_quantity' | 'images'> & {
  image: string | null; images?: string[]; price?: number; old_price: number | string | null; new_price: number | string | null; average_rate: number | string | null; max_quantity?: number;
};

// The API names its own host in picture addresses. The page reads them through its own origin, so WebGL and canvas may use them.
export const photo = (address: string) => { try { return new URL(address, location.origin).pathname; } catch { return address; } };

export function toPiece(raw: RawPiece): Piece {
  const old = Number(raw.old_price ?? raw.price ?? 0), now = Number(raw.new_price ?? 0);
  const named = raw.images?.filter((one) => one?.trim()) ?? [], images = named.length ? named : raw.image ? [raw.image] : [];
  return {
    id: raw.id, name: raw.name, english_name: raw.english_name, details: raw.details, details_en: raw.details_en, images: [...new Set(images.map(photo))],
    price: now > 0 ? now : old, was: now > 0 && now < old ? old : null, in_stock: raw.in_stock,
    rate: Number(raw.average_rate) || null, max_quantity: raw.max_quantity ?? 1, category: raw.category, created_at: raw.created_at, lettering: raw.lettering,
  };
}

/** The order in which the shop shows its products until the customer chooses another. */
export const newestFirst = (a: Piece, b: Piece) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id;

const pieces = (answer: { data: { products: RawPiece[] } }) => answer.data.products.map(toPiece);
export const shop = {
  all: () => api<{ data: { products: RawPiece[] } }>('/customers/search').then(pieces),
  soldOut: () => api<{ data: { products: RawPiece[] } }>('/customers/search?sold_out=1').then(pieces),
  find: (q: string) => api<{ data: { products: RawPiece[] } }>(`/customers/search?q=${encodeURIComponent(q)}`).then(pieces),
  /** The categories that have something in stock, or something sold out. */
  categories: () => api<{ data: { categories: Category[] } }>('/customers/categories').then((a) => a.data.categories),
  soldOutCategories: () => api<{ data: { categories: Category[] } }>('/customers/categories?sold_out=1').then((a) => a.data.categories),
  piece: (id: number) => api<{ data: { product: RawPiece } }>('/customers/products/details', { method: 'POST', body: { product_id: id } }).then((a) => toPiece(a.data.product)),
  similar: (id: number) => api<{ data: { products: RawPiece[] } }>(`/customers/products/${id}/similar`).then(pieces),
  reviews: (id: number, stars?: number) => api<{ data: Reviews }>(`/customers/products/${id}/reviews${stars ? `?rating=${stars}` : ''}`).then((a) => a.data),
  myReview: (id: number) => api<{ data: { eligible: boolean; review: MyReview | null; rules: ReviewRules } }>(`/customers/products/${id}/reviews/mine`).then((a) => a.data),
  sendReview: (id: number, rating: number, text: string) => api<{ data: { review: MyReview } }>(`/customers/products/${id}/reviews`, { method: 'POST', body: { rating, text } }).then((a) => a.data.review),
  storeReviews: () => api<{ data: { reviews: Review[] } }>('/customers/store-feedback/highlights').then((a) => a.data.reviews),
  branches: () => api<{ branches: Branch[] }>('/customers/branches').then((a) => a.branches),
};
export type Review = { author: string | null; rating: number; text: string | null; submitted_at: string | null; reply: { text?: string } | string | null };
/** The newest 50 reviews, and a summary of all of them: `distribution` counts them by their stars. */
export type Reviews = { summary: { average: number | null; count: number; distribution: Record<string, number> }; reviews: Review[] };
/** A customer's own review, with the status only they see. */
export type MyReview = Omit<Review, 'author'> & { status: 'published' | 'pending' | 'hidden'; hidden_reason: string | null };
export type ReviewRules = { product_text_max: number; decision_hours: number; auto_publish_days: number };
export type Branch = { id: number; name: string; english_name: string | null; address: string | null; english_address: string | null; phone: string | null };
