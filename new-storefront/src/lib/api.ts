// Same-origin requests through the proxy, with the customer cookie session (decisions/0014).
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string | null, message: string, readonly body: Record<string, unknown>) { super(message); }
}

const cookie = (name: string) => {
  const hit = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
};
const newToken = () => fetch('/sanctum/customers/csrf-cookie', { headers: { Accept: 'application/json' } });

type Options = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal };

export async function api<T>(path: string, { method = 'GET', body, form, signal }: Options = {}): Promise<T> {
  const send = () => {
    const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': document.documentElement.lang };
    if (method !== 'GET') headers['X-XSRF-TOKEN'] = cookie('XSRF-CUSTOMER') ?? '';
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(`/api${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)), signal });
  };
  if (method !== 'GET' && !cookie('XSRF-CUSTOMER')) await newToken();
  let answer = await send();
  if (answer.status === 419) { await newToken(); answer = await send(); }
  const data = await answer.json().catch(() => ({}));
  if (!answer.ok) throw new ApiError(answer.status, data.code ?? data.error_code ?? null, data.message ?? answer.statusText, data);
  return data as T;
}

export type Category = { id: number; name: string; english_name: string | null; products_count?: number };
export type Piece = {
  id: number; name: string; english_name: string | null; details: string | null; images: string[];
  price: number; was: number | null; in_stock: boolean; rate: number | null; max_quantity: number; category: Category | null;
};
type RawPiece = Omit<Piece, 'price' | 'was' | 'rate' | 'max_quantity' | 'images'> & {
  image: string | null; images?: string[]; price?: number; old_price: number | string | null; new_price: number | string | null; average_rate: number | string | null; max_quantity?: number;
};

// The API names its own host in picture addresses. The page reads them through its own origin, so WebGL and canvas may use them.
export const photo = (address: string) => { try { return new URL(address, location.origin).pathname; } catch { return address; } };

export function toPiece(raw: RawPiece): Piece {
  const old = Number(raw.old_price ?? raw.price ?? 0), now = Number(raw.new_price ?? 0);
  const images = raw.images?.length ? raw.images : raw.image ? [raw.image] : [];
  return {
    id: raw.id, name: raw.name, english_name: raw.english_name, details: raw.details, images: images.map(photo),
    price: now > 0 ? now : old, was: now > 0 && now < old ? old : null, in_stock: raw.in_stock,
    rate: Number(raw.average_rate) || null, max_quantity: raw.max_quantity ?? 1, category: raw.category,
  };
}

const pieces = (answer: { data: { products: RawPiece[] } }) => answer.data.products.map(toPiece);
export const shop = {
  all: () => api<{ data: { products: RawPiece[] } }>('/customers/search').then(pieces),
  soldOut: () => api<{ data: { products: RawPiece[] } }>('/customers/search?sold_out=1').then(pieces),
  find: (q: string) => api<{ data: { products: RawPiece[] } }>(`/customers/search?q=${encodeURIComponent(q)}`).then(pieces),
  categories: () => api<{ data: { categories: Category[] } }>('/customers/categories').then((a) => a.data.categories),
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
