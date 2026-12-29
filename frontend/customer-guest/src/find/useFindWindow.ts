import { useEffect, useMemo, useState, type ClipboardEvent } from 'react';
import { errorText } from '../lib/answer';
import { newestFirst, shop, type Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import type { MatchShown } from './matching';
import { searchPage } from './open';
import { useMatches } from './useSearch';
import { usePhotoMatches, type FoundProduct } from './useVisualSearch';
import { PHOTO } from './words/photo';
import { SEARCH } from './words/search';
import { FIND } from './words/window';

/** How many products it shows, and how long it waits after a letter before it asks the shop. */
const SHOWN = 4, WAIT = 200;

/** One product of the list. */
export type Row = MatchShown & { key: string; to: string; link?: FoundProduct['link'] };

/** The value once it has stayed the same for `ms`. */
function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setSettled(value), ms); return () => clearTimeout(timer); }, [value, ms]);
  return settled;
}

/** A photo that is pasted. Office programs add a picture of the copied words to them: there the words are meant. */
function photoIn({ clipboardData: { files, types } }: ClipboardEvent) {
  return types.includes('text/plain') && types.includes('text/html') ? undefined : files[0];
}

/** The search window: the first products of the shop, then those that fit the words, or those closest to a photo. Everything ends with it. */
export function useFindWindow() {
  const { lang } = useLang(), words = FIND[lang];
  const photo = usePhotoMatches(true), byPhoto = photo.state !== 'idle';
  const [typed, setTyped] = useState('');
  const wanted = typed.trim(), settled = useSettled(wanted, WAIT), asked = wanted && settled;
  const { data: pieces, failed: noPieces } = useLoad('pieces', shop.all);
  const first = useMemo(() => pieces?.toSorted(newestFirst), [pieces]);
  const { found, failed, error, retry } = useMatches(asked);

  // The list stays until the next one is here, with the words it belongs to.
  const now = asked ? found : first;
  const [kept, setKept] = useState({ list: now, asked });
  if (now && now !== kept.list) setKept({ list: now, asked });
  const shown = now ? { list: now, asked } : kept;

  const row = (piece: Piece): Row => ({ key: String(piece.id), id: piece.id, to: `/products/${piece.id}`, name: nameOf(piece, lang), picture: piece.images[0] ?? null, price: piece.price, inStock: piece.in_stock });
  const byWords = {
    state: asked && failed && !found ? 'failed' as const : shown.list ? (shown.list.length ? 'some' as const : 'none' as const) : noPieces ? 'empty' as const : 'loading' as const,
    rows: (shown.list ?? []).slice(0, SHOWN).map(row),
    /** For the one line of `none` and of `failed`. */
    text: asked && failed && !found ? `${SEARCH[lang].errorTitle}. ${errorText(error, lang) ?? SEARCH[lang].errorText}` : words.none(shown.asked),
    said: asked && found ? (found.length ? SEARCH[lang].results(found.length, asked) : words.none(asked)) : '',
    retry,
  };
  return {
    /** The words in the field, and the page with everything the shop has for them. */
    typed, setTyped, wanted, results: searchPage(wanted),
    byWords,
    /** Null until there is a photo. `first`: it searches and has nothing to show yet. */
    byPhoto: byPhoto ? { ...photo, rows: (photo.closest ? [photo.closest, ...photo.others] : []).slice(0, SHOWN), title: photo.searching ? PHOTO[lang].searching : photo.closest ? PHOTO[lang].bestMatch : photo.problem?.title ?? PHOTO[lang].noMatchTitle } : null,
    /** The ways to give a photo: the button, the paste, and dropping it anywhere while the window is open. */
    device: photo.device, fileInput: photo.fileInput, choosePhoto: photo.chooseFromDevice, dropPlace: photo.dropPlace, over: photo.over,
    paste: (event: ClipboardEvent) => { const file = photoIn(event); if (file) { event.preventDefault(); photo.searchWith(file); } },
  };
}
