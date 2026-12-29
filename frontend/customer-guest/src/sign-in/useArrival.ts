import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { saveNow } from '../account/wishlist';
import { SAVING_WORDS } from '../account/words/wishlist';
import { ApiError } from '../lib/api';
import { useLang } from '../lib/lang';
import { forgetWay, useWayBack } from '../lib/places';
import { useSession, type User } from '../lib/session';
import { useToast } from '../lib/toast';

/** After any way of signing in: the page that asked for it opens again (GuestOnly in Private.tsx), what the guest wanted to add goes into the cart, and what they wanted to save into the wishlist. */
export function useArrival() {
  const { enter, add } = useSession();
  const { add: wanted, save } = useWayBack();
  const { lang } = useLang(), words = SAVING_WORDS[lang];
  const go = useNavigate(), say = useToast();
  return useCallback(async (user: User) => {
    enter(user);
    forgetWay();
    if (save) {
      await saveNow(save).then(() => say({ kind: 'done', text: words.added }), (error: unknown) => {
        console.error('useArrival: the product was not saved', { product: save, status: error instanceof ApiError ? error.status : 0 });
        say({ kind: 'error', text: words.notAdded });
      });
    }
    if (!wanted) return;
    const refused = await add(wanted.product, wanted.count).then(() => null, (error) => (error instanceof ApiError && error.code) || 'failed');
    if (refused) void go('/cart', { replace: true, state: { refused } });
  }, [enter, add, wanted, save, go, say, words]);
}
