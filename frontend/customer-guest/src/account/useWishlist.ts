import { useState } from 'react';
import { errorText } from '../lib/answer';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { useSaving } from './useHeart';
import { useWish, useWishes } from './wishlist';
import { WISHLIST_COPY } from './words/wishlist';

/**
 * The customer's saved products. Sets the browser's title. A product that is taken out here keeps its place in `places` until the page
 * is left, so it can be brought back where it was: `useWishPlace` tells which it is.
 */
export function useWishlist() {
  const { lang } = useLang();
  const words = WISHLIST_COPY[lang];
  useTitle(words.title);
  const { wishes, error, retry } = useWishes();
  const [seen, setSeen] = useState<Piece[]>([]), [taken, setTaken] = useState<ReadonlySet<number>>(new Set());
  // The newest first, as the server has them. After that nobody changes places: a product that is brought back would come first otherwise.
  const now = new Map(wishes?.map(({ piece }) => [piece.id, piece])), known = new Set(seen.map(({ id }) => id)), more = [...now.values()].filter(({ id }) => !known.has(id));
  if (more.length) setSeen([...more, ...seen]);
  const places = seen.filter(({ id }) => now.has(id) || taken.has(id)).map((one) => now.get(one.id) ?? one);
  return {
    state: wishes ? (places.length || more.length ? 'some' as const : 'none' as const) : error !== undefined ? 'failed' as const : 'loading' as const,
    problem: !wishes && error !== undefined ? errorText(error, lang) : null, retry,
    /** «6 منتجات محفوظة», or that there is none. */
    count: wishes?.length ? words.count(wishes.length) : words.emptyTitle,
    places,
    /** For `useWishPlace`. */
    keepPlace: (id: number) => setTaken((was) => new Set(was).add(id)),
  };
}

/** One place on the wall: the product is there, or it was taken out and `press` brings it back. Shown at once, and put right when the server refuses. */
export function useWishPlace(piece: Piece, keepPlace: (id: number) => void) {
  const { lang } = useLang();
  const words = WISHLIST_COPY[lang], name = nameOf(piece, lang);
  const { saved, busy, toggle } = useWish(piece.id), change = useSaving(), label = saved ? words.remove : words.bringBack;
  return {
    name, saved, busy, label, longLabel: `${label}: ${name}`, kind: piece.category && { name: nameOf(piece.category, lang), to: `/shop?category=${piece.category.id}` },
    press: () => { if (busy) return; if (saved) keepPlace(piece.id); void change(piece.id, !saved, toggle); },
  };
}
