import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '../lib/answer';
import type { Piece } from '../lib/api';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { useWish } from './wishlist';

/** What a press on a product's heart does and says, wherever the heart stands. */
export function useHeart(piece: Piece) {
  const { t } = useLang();
  const { state } = useSession();
  const { saved, busy, toggle } = useWish(piece.id);
  const say = useToast(), go = useNavigate(), { pathname, search } = useLocation();

  const signIn = () => {
    say({ text: t('سجّل الدخول لتحفظ المنتجات في المفضلة.', 'Sign in to save products to your wishlist.') });
    // A private page is already on its own way to the sign-in page.
    if (location.pathname === pathname) void go('/login', { state: { from: `${pathname}${search}` } });
  };
  const press = async () => {
    if (busy) return;
    if (state !== 'in') { signIn(); return; }
    try {
      await toggle();
      say({ kind: 'done', text: saved ? t('أُزيل المنتج من المفضلة.', 'Removed from wishlist.') : t('أُضيف المنتج إلى المفضلة.', 'Added to wishlist.') });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 401) { signIn(); return; }
      console.error('useHeart.press: the wishlist did not change', { product: piece.id, saving: !saved, status });
      say({ kind: 'error', text: saved ? t('تعذّرت إزالة المنتج من المفضلة، أعد المحاولة.', 'Could not remove the product from your wishlist. Try again.') : t('تعذّرت إضافة المنتج إلى المفضلة، أعد المحاولة.', 'Could not add the product to your wishlist. Try again.') });
    }
  };
  return { saved, busy, press };
}
