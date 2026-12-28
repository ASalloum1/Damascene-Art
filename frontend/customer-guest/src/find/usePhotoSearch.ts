import { MAX_AI_PHOTO_BYTES } from '@shared/aiPhoto.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigationType } from 'react-router';
import { api, ApiError, type Category } from '../lib/api';
import { customerFetch, customerSession, onCustomerDeparture } from '../lib/customer';
import type { Frame } from '../parts/shapes';

export type Match = {
  product: { id: number; name: string; price: number; in_stock: boolean; thumbnail_url: string | null; category: Category | null };
  product_image_id: number; matched_image_url: string | null; similarity_score: number; /** Its place among all the matches, from 1. */ rank: number;
  /** The closest stands alone, then come the next closest of any kind, then the others of its kind (ADR 0068). */
  group: 'closest' | 'close' | 'same_kind';
};
export type Pages = { page: number; total_pages: number; total_results: number };
type Answer = { query_id: number | null; service_available?: boolean; results?: Match[]; pagination?: Pages | null };
export type Trouble = 'unsupported_file' | 'file_too_large' | 'rate_limited' | 'generic';
/** The piece that the customer marked on the photo. All numbers are parts of the photo's width; `low` is its height. */
export type Marked = { frame: Frame; low: number };
export type PhotoSearch = {
  status: 'idle' | 'searching' | 'results' | 'unavailable' | 'error';
  /** The customer's photo, as an address that lives as long as this visit to the page. */
  photo: string | null;
  /** Then only the piece was searched for, and not the whole photo. */
  marked: Marked | null;
  /** The photo is open to mark a piece on it. */
  marking: boolean;
  results: Match[]; pages: Pages | null; trouble: Trouble | null;
  /** The closest of all, also while another page of matches is read. */
  best: Match | null;
};

export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const PER_PAGE = '10';
const IDLE: PhotoSearch = { status: 'idle', photo: null, marked: null, marking: false, results: [], pages: null, trouble: null, best: null };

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

/** `cut`: the marked piece alone, which is sent instead of the photo. */
type Now = { file: File | null; photo: string | null; marked: Marked | null; cut: File | null; query: number | null; request: AbortController | null };
const NOTHING: Now = { file: null, photo: null, marked: null, cut: null, query: null, request: null };
/** Nothing found yet for this photo, or for the piece on it. */
const before = ({ photo, marked }: Now): PhotoSearch => ({ ...IDLE, photo, marked });
type Left = { who: number | null; state: PhotoSearch; now: Now; /** The window gave it to the page, which shows it however it is opened. */ given?: boolean };
/** The search of the last visit to the page, for the customer who opened a match and comes Back. A reload, or somebody else signing in, ends it. */
let left: Left | null = null;
onCustomerDeparture(() => {
  if (left?.now.photo) URL.revokeObjectURL(left.now.photo);
  left = null;
});
/** The page while it is open: it takes what the window gives at once. */
let openPage: ((given: Left) => void) | null = null;
const who = () => customerSession().user?.id ?? null;

/**
 * The search by a photo. A newer photo, another page, leaving and starting again all stop the request that is on its way. `inWindow`: it
 * runs in the window of the header, which leaves nothing behind when it closes, unless it hands its search over to the page.
 */
export function usePhotoSearch(inWindow = false) {
  const back = useNavigationType() === 'POP';
  const [start] = useState(() => (!inWindow && left && left.who === who() && (back || left.given) ? left : null));
  const [state, setState] = useState(start?.state ?? IDLE);
  const now = useRef<Now>(start?.now ?? { ...NOTHING }), shown = useRef(state);
  useEffect(() => { shown.current = state; }, [state]);

  const forget = useCallback(() => {
    const here = now.current;
    here.request?.abort();
    here.request = null; // an answer that still comes finds that nobody waits for it
    if (here.photo) URL.revokeObjectURL(here.photo);
    now.current = { ...NOTHING };
  }, []);
  useEffect(() => {
    if (inWindow) return forget;
    if (left?.now.photo && left.now !== now.current) URL.revokeObjectURL(left.now.photo);
    left = null;
    openPage = ({ state, now: given }) => { forget(); now.current = given; setState(state); };
    return () => {
      openPage = null;
      now.current.request?.abort();
      now.current.request = null;
      left = now.current.file ? { who: who(), state: { ...shown.current, marking: false }, now: now.current } : null;
    };
  }, [forget, inWindow]);
  /** Gives the finished search to the page of the photo search, which is opened next: the photo is not sent a second time. `marking`: there the customer marks the piece at once. */
  const handOver = useCallback((marking = false) => {
    if (!now.current.file) return;
    const given: Left = { who: who(), state: { ...shown.current, marking }, now: now.current, given: true };
    now.current = { ...NOTHING };
    if (openPage) openPage(given); else left = given;
  }, []);
  const startAgain = useCallback(() => { forget(); setState(IDLE); }, [forget]);
  useEffect(() => onCustomerDeparture(startAgain), [startAgain]);

  const ask = useCallback(async (page: number) => {
    const here = now.current;
    if (!here.file) return;
    here.request?.abort();
    const end = (end: Partial<PhotoSearch>) => { here.query = null; here.request = null; setState({ ...before(here), ...end }); };
    const request = new AbortController();
    here.request = request;
    const form = new FormData();
    form.append('file', here.cut ?? here.file);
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
    const trouble = wrongWith(file);
    setState({ ...before(now.current), status: trouble ? 'error' : 'searching', trouble });
    if (!trouble) void ask(1);
  }, [ask, forget]);
  const setMarking = useCallback((marking: boolean) => setState((was) => ({ ...was, marking })), []);
  /** Searches for the marked piece alone. The photo stays, so that the customer can mark another place on it. */
  const searchPiece = useCallback((marked: Marked, cut: File) => {
    Object.assign(now.current, { marked, cut });
    setState({ ...before(now.current), status: 'searching' });
    void ask(1);
  }, [ask]);
  /** The same photo again, for a trouble that can pass. */
  const retry = useCallback(() => {
    if (now.current.file && wrongWith(now.current.file)) return;
    setState({ ...before(now.current), status: 'searching' });
    void ask(1);
  }, [ask]);
  const turnTo = useCallback((page: number) => { setState((was) => ({ ...was, status: 'searching' })); void ask(page); }, [ask]);

  // It was still searching when the customer left.
  const waits = start?.state.status === 'searching' ? start.state.pages?.page ?? 1 : null;
  useEffect(() => {
    if (!waits) return;
    const soon = setTimeout(() => void ask(waits));
    return () => clearTimeout(soon);
  }, [ask, waits]);

  /** Tells the shop which match was opened. It outlives the page (keepalive), and nobody waits for it or hears of its failure. */
  const opened = useCallback((match: Match) => {
    const { query } = now.current;
    if (!query) return;
    const body = JSON.stringify({ query_id: query, product_id: match.product.id, result_position: match.rank, similarity_score: match.similarity_score });
    customerFetch('/api/visual-search/click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }, { purpose: 'guest' }).catch(() => {});
  }, []);

  return { state, search, setMarking, searchPiece, retry, turnTo, startAgain, opened, handOver };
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
