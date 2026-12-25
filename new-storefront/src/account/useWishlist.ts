import type { MouseEvent } from 'react';
import { errorText } from '../lib/answer';
import { nameOf, useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { useFocusNext } from './useFocusNext';
import { useSaving } from './useHeart';
import { removeWish, useWishes } from './wishlist';
import { WISHLIST_COPY } from './words/wishlist';

/** The customer's saved products. Sets the browser's title. */
export function useWishlist() {
  const { lang } = useLang();
  const words = WISHLIST_COPY[lang];
  useTitle(words.title);
  const { wishes, error, retry } = useWishes();
  const change = useSaving();
  const { place, focus } = useFocusNext<`remove:${number}` | 'shop'>();
  return {
    state: wishes ? (wishes.length ? 'some' as const : 'none' as const) : error !== undefined ? 'failed' as const : 'loading' as const,
    problem: !wishes && error !== undefined ? errorText(error, lang) : null, retry,
    /** «6 منتجات محفوظة», or '' when there is none. */
    count: wishes?.length ? words.count(wishes.length) : '',
    /**
     * The newest first. `kind` is the category it belongs to, with the shop's page of it. A removed product leaves at
     * once, and comes back when the server refuses. After the keyboard removed it, the focus goes on to the next
     * product's control, or to the way to the shop: give each control its `removeControl` as ref, and that link `shopLink`.
     */
    wishes: (wishes ?? []).map((wish, at, all) => {
      const { piece } = wish, next = all[at + 1] ?? all[at - 1];
      return {
        piece, kind: piece.category && { name: nameOf(piece.category, lang), to: `/shop?category=${piece.category.id}` },
        removeLabel: words.removeLabel(nameOf(piece, lang)), removeControl: place(`remove:${piece.id}`),
        remove: (event: MouseEvent) => {
          void change(piece.id, false, () => removeWish(wish));
          if (event.detail === 0) focus(next ? `remove:${next.piece.id}` : 'shop');
        },
      };
    }),
    shopLink: place('shop'),
  };
}
