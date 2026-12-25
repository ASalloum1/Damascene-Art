import { MAX_AI_PHOTO_BYTES } from '@shared/aiPhoto.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Category } from '../lib/api';
import { customerFetch } from '../lib/customer';

export type Match = {
  product: { id: number; name: string; price: number; in_stock: boolean; thumbnail_url: string | null; category: Category | null };
  product_image_id: number; matched_image_url: string | null; similarity_score: number; /** Its place among all the matches, from 1. */ rank: number;
};
export type Pages = { page: number; total_pages: number; total_results: number };
type Answer = { query_id: number | null; service_available?: boolean; results?: Match[]; pagination?: Pages | null };
export type Trouble = 'unsupported_file' | 'file_too_large' | 'rate_limited' | 'generic';
export type PhotoSearch = {
  status: 'idle' | 'searching' | 'results' | 'unavailable' | 'error';
  /** The customer's photo, as an address that lives as long as this visit to the page. */
  photo: string | null;
  results: Match[]; pages: Pages | null; trouble: Trouble | null;
  /** The closest of all. It stays beside the photo while the list goes from page to page. */
  best: Match | null;
};

export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const PER_PAGE = '10';
const IDLE: PhotoSearch = { status: 'idle', photo: null, results: [], pages: null, trouble: null, best: null };

/** What the server would refuse is refused before it is uploaded. */
function wrongWith(file: File): Trouble | null {
  if (!PHOTO_TYPES.split(',').includes(file.type)) return 'unsupported_file';
  return file.size > MAX_AI_PHOTO_BYTES ? 'file_too_large' : null;
}
function troubleOf(error: unknown): Trouble {
  if (!(error instanceof ApiError)) return 'generic';
  if (error.status === 413 || error.code === 'file_too_large') return 'file_too_large';
  if (error.status === 422 || error.code === 'unsupported_file') return 'unsupported_file';
  return error.status === 429 ? 'rate_limited' : 'generic';
}

/** The search by a photo. A newer photo, another page, leaving and starting again all stop the request that is on its way. */
export function usePhotoSearch() {
  const [state, setState] = useState(IDLE);
  const now = useRef<{ file: File | null; photo: string | null; query: number | null; request: AbortController | null }>({ file: null, photo: null, query: null, request: null });

  const forget = useCallback(() => {
    const here = now.current;
    here.request?.abort();
    here.request = null; // an answer that still comes finds that nobody waits for it
    if (here.photo) URL.revokeObjectURL(here.photo);
    now.current = { file: null, photo: null, query: null, request: null };
  }, []);
  useEffect(() => forget, [forget]);
  const startAgain = useCallback(() => { forget(); setState(IDLE); }, [forget]);

  const ask = useCallback(async (page: number) => {
    const here = now.current;
    if (!here.file) return;
    here.request?.abort();
    const end = (end: Partial<PhotoSearch>) => { here.query = null; here.request = null; setState({ ...IDLE, photo: here.photo, ...end }); };
    const trouble = wrongWith(here.file);
    if (trouble) { end({ status: 'error', trouble }); return; }

    const request = new AbortController();
    here.request = request;
    const form = new FormData();
    form.append('file', here.file);
    form.append('page', String(page));
    form.append('per_page', PER_PAGE);
    try {
      const answer = await api<Answer>('/visual-search', { method: 'POST', form, signal: request.signal, guest: true });
      if (here.request !== request) return;
      if (answer.service_available === false) { end({ status: 'unavailable' }); return; }
      here.query = answer.query_id;
      here.request = null;
      const results = answer.results ?? [], pages = answer.pagination ?? null;
      setState((was) => ({ ...was, status: 'results', results, pages, best: (page > 1 && was.best) || (results[0] ?? null) }));
    } catch (error) {
      if (here.request !== request) return;
      end(error instanceof ApiError && error.status === 503 ? { status: 'unavailable' } : { status: 'error', trouble: troubleOf(error) });
    }
  }, []);

  const search = useCallback((file: File) => {
    forget();
    now.current.file = file;
    now.current.photo = URL.createObjectURL(file);
    setState({ ...IDLE, status: 'searching', photo: now.current.photo });
    void ask(1);
  }, [ask, forget]);
  const retry = useCallback(() => {
    setState({ ...IDLE, status: 'searching', photo: now.current.photo });
    void ask(1);
  }, [ask]);
  const turnTo = useCallback((page: number) => { setState((was) => ({ ...was, status: 'searching' })); void ask(page); }, [ask]);

  /** Tells the shop which match was opened. It outlives the page (keepalive), and nobody waits for it or hears of its failure. */
  const opened = useCallback((match: Match) => {
    const { query } = now.current;
    if (!query) return;
    const body = JSON.stringify({ query_id: query, product_id: match.product.id, result_position: match.rank, similarity_score: match.similarity_score });
    customerFetch('/api/visual-search/click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }, { purpose: 'guest' }).catch(() => {});
  }, []);

  return { state, search, retry, turnTo, startAgain, opened };
}

/** True once `active` has stayed true for `ms`. */
export function useSlow(active: boolean, ms: number) {
  const [slow, setSlow] = useState(false);
  if (!active && slow) setSlow(false); // while rendering, so that no frame shows a notice that is over
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(timer);
  }, [active, ms]);
  return active && slow;
}
