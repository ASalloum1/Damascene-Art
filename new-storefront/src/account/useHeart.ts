import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '../lib/answer';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { useWish } from './wishlist';
import { SAVING_WORDS } from './words/wishlist';

/** Runs a change of the wishlist and says how it went. A guest hears why, and goes to sign in and back: what they wanted to save is saved then (useArrival). */
export function useSaving() {
  const { lang } = useLang();
  const words = SAVING_WORDS[lang];
  const { state } = useSession();
  const say = useToast(), go = useNavigate(), { pathname, search } = useLocation();
  return useCallback(async (product: number, saves: boolean, change: () => Promise<void>) => {
    const signIn = () => {
      say({ text: words.signIn });
      // A private page is already on its own way to the sign-in page.
      if (location.pathname === pathname) void go('/login', { state: { from: `${pathname}${search}`, ...(saves && { save: product }) } });
    };
    if (state !== 'in') { signIn(); return; }
    try {
      await change();
      say({ kind: 'done', text: saves ? words.added : words.removed });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 401) { signIn(); return; }
      console.error('useSaving: the wishlist did not change', { product, saves, status });
      say({ kind: 'error', text: saves ? words.notAdded : words.notRemoved });
    }
  }, [go, pathname, say, search, state, words]);
}

/** Saving one product to the wishlist, or taking it out, wherever that is offered. */
export function useHeart(piece: Piece) {
  const { lang } = useLang();
  const { saved, busy, toggle } = useWish(piece.id);
  const change = useSaving();
  return {
    /** Shows the new state at once, and the old one again when the server refuses: for `aria-pressed`. */
    saved,
    /** A press while `busy` does nothing: `aria-busy`, not `disabled`. */
    busy, press: async () => { if (!busy) await change(piece.id, !saved, toggle); },
    /** A sold-out product can only be taken out. When this is false, there is no control. */
    offered: piece.in_stock || saved,
    /** «إضافة {name} إلى المفضلة», in both states. */
    label: SAVING_WORDS[lang].saveLabel(nameOf(piece, lang)),
  };
}
