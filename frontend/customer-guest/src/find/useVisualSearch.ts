import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type MouseEvent } from 'react';
import { shop } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { shownOf, type MatchShown } from './matching';
import { PHOTO_TYPES, usePhotoSearch, useSlow, type Match } from './usePhotoSearch';
import { PHOTO } from './words/photo';

/** A search takes 7 seconds or less on our own hardware (NFR-P02). Past this the page says that it is still looking. */
const SLOW = 6000;

/** A product that looks like the customer's photo. */
export type FoundProduct = MatchShown & {
  key: string; kind: string | null; to: string;
  /** 50 to 100, or null: under one half it says nothing. */
  percent: number | null;
  /** Its place among all matches, from 1: the closest. */
  place: number; group: Match['group'];
  /** For the link to `to`. The shop learns which match was opened, also in a new tab. */
  link: { onClick: () => void; onAuxClick: (event: MouseEvent) => void };
};

const holdsFile = (event: DragEvent) => event.dataTransfer.types.includes('Files');

/** Searching the shop by a photo, on its page and `inWindow`: what was found, what went wrong, and the ways to give a photo. Everybody may, without signing in. */
export function usePhotoMatches(inWindow = false) {
  const { lang } = useLang();
  const words = PHOTO[lang];
  const { state: { status, photo, marked, marking, results, pages, trouble, best }, search, setMarking, searchPiece, retry, turnTo, startAgain, opened, handOver } = usePhotoSearch(inWindow);
  const searching = status === 'searching', slow = useSlow(searching, SLOW);
  const [over, setOver] = useState(false);
  const device = useRef<HTMLInputElement>(null);

  // The search sends a product's Arabic name only. Its English name is with the shop's products.
  const english = lang === 'en' && results.length > 0;
  const { data: pieces } = useLoad(english ? 'pieces' : null, shop.all);
  const { data: soldOut } = useLoad(english && results.some(({ product }) => !product.in_stock) ? 'sold-out' : null, shop.soldOut);
  const found = (match: Match): FoundProduct => {
    const { product, similarity_score: score } = match;
    return {
      ...shownOf(match, english ? [...(pieces ?? []), ...(soldOut ?? [])] : [], lang), key: `${product.id}-${match.product_image_id}`, to: `/products/${product.id}`, place: match.rank, group: match.group, kind: product.category && nameOf(product.category, lang),
      percent: Number.isFinite(score) && score >= 0.5 ? Math.round(score * 100) : null,
      link: { onClick: () => opened(match), onAuxClick: (event) => { if (event.button === 1) opened(match); } },
    };
  };

  const take = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) search(file); };
  const closest = best && found(best), total = pages?.total_results ?? results.length;
  const failed = status === 'error' || status === 'unavailable';
  /** Nothing was found: a small piece can be marked, and after that only another photo helps. */
  const hint = marked ? words.noMatchHint : words.smallHint;
  return {
    /** `none`: it looked and found nothing that is close. */
    state: status === 'results' ? (best ? 'found' as const : 'none' as const) : failed ? 'failed' as const : status, searching,
    /** The address of the customer's own photo. It never leaves this browser except for the search, and is not kept by the shop. */
    photo,
    /** The piece on it that was searched for, and whether the photo is open to mark one. */
    marked, marking, setMarking, searchPiece, hint,
    /** What could not be done, in two sentences, and what helps: the same photo again (`retry`), another photo, or the search by words, which works without this service. */
    problem: !failed ? null : status === 'unavailable'
      ? { title: words.unavailableTitle, text: words.unavailableHint, helps: { retry: true, another: false, words: true } }
      : { title: trouble === 'rate_limited' ? words.limitTitle : words.errorTitle, text: words.errors[trouble ?? 'generic'], helps: { retry: trouble === 'rate_limited' || trouble === 'generic', another: trouble !== 'rate_limited', words: true } },
    /** The closest product, and the ones after it. While another page of them is read, both stay. */
    closest, others: results.filter((match) => match !== best).map(found),
    /** «7 منتجات مشابهة»: all matches, on every page. */
    count: total ? words.count(total) : '',
    /** Null when everything fits on one page of ten. */
    pages: pages && pages.total_pages > 1 ? { page: pages.page, total: pages.total_pages } : null,
    turnTo,
    /** It takes longer than usual: say `words.slow`. */
    slow,
    /** For a polite status that is always on the page. */
    said: searching ? (slow ? words.slow : words.searching) : closest ? `${words.bestMatch}: ${closest.name}. ${words.count(total)}` : status === 'results' ? `${words.noMatchTitle}. ${hint}` : '',
    /** A hidden `<input type="file" {...}>` for the photos of the device. */
    device, fileInput: { type: 'file' as const, accept: PHOTO_TYPES, hidden: true, onChange: take },
    /** Searches with this photo, which the customer did not choose from the device. */
    searchWith: search,
    chooseFromDevice: () => device.current?.click(),
    /** For the place where a photo can be dropped, and whether one is over it now. Only one more way: there is always a control too. */
    dropPlace: {
      onDragOver: (event: DragEvent) => { if (!holdsFile(event)) return; event.preventDefault(); setOver(true); },
      onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
      onDrop: (event: DragEvent) => { if (!holdsFile(event)) return; event.preventDefault(); setOver(false); const file = event.dataTransfer.files[0]; if (file) search(file); },
    },
    over,
    retry,
    /** Takes the photo away and starts from the beginning. */
    startAgain,
    /** Call it before the page of the photo search is opened: it goes on with this answer, and the photo is not sent a second time. */
    handOver,
  };
}

/** The page of the photo search. Sets the browser's title. */
export function useVisualSearch() {
  const { lang } = useLang();
  const words = PHOTO[lang];
  const say = useToast();
  const { turnTo, startAgain, searchPiece, ...matches } = usePhotoMatches(), { searching, marked } = matches, idle = matches.state === 'idle';
  const camera = useRef<HTMLInputElement>(null);
  const startPlace = useRef<HTMLButtonElement>(null), answerPlace = useRef<HTMLHeadingElement>(null), othersPlace = useRef<HTMLHeadingElement>(null);
  useTitle(words.title);

  // The control that was pressed leaves with its state, so the focus goes to what took its place.
  const before = useRef(idle);
  useEffect(() => {
    if (before.current === idle) return;
    before.current = idle;
    (idle ? startPlace : answerPlace).current?.focus();
  }, [idle]);
  // So does the button that opened the photo, once the marked piece is searched for: the answer comes at the top of the page.
  const pieceSent = useRef(false);
  useEffect(() => {
    if (!marked || !pieceSent.current) return;
    pieceSent.current = false;
    answerPlace.current?.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  }, [marked]);
  // Another page of matches is read from its beginning.
  const turned = useRef(false);
  useEffect(() => {
    if (searching || !turned.current) return;
    turned.current = false;
    othersPlace.current?.focus({ preventScroll: true });
    othersPlace.current?.scrollIntoView();
  }, [searching]);

  return {
    ...matches,
    searchPiece: (...piece: Parameters<typeof searchPiece>) => { pieceSent.current = true; searchPiece(...piece); },
    turnTo: (page: number) => { turned.current = true; turnTo(page); },
    /** A second hidden `<input type="file">`, with `fileInput` and `cameraInput`: it opens the camera of a phone (a computer shows its files). */
    camera, cameraInput: { capture: 'environment' as const }, takePhoto: () => camera.current?.click(),
    /** While it is still searching, it stops the search and a toast says so. */
    startAgain: () => { startAgain(); if (searching) say({ text: words.cancelled, kind: 'info', lasts: 2500 }); },
    /** Where the focus goes: `startPlace` is the control that chooses a photo, the other two are headings with `tabIndex={-1}`: of the answer, and of the matches after the closest. */
    startPlace, answerPlace, othersPlace,
  };
}
