import { createContext, use, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { forget } from '../assistant/chat';
import { api, photo } from './api';
import { clearCustomer, confirmCustomer, customerSession, notifyCustomerChange, onCustomerSession, watchCustomerSession, type Customer, type Session } from './customer';
import { takeGooglePicture } from './google-picture';
import { freshen, mine, put, reload, useLoad } from './load';
import { disconnectRealtime } from './realtime';

export type User = Customer;
export type Line = {
  id: number; product_id: number; count: number; current_unit_price: number; current_sum_price: number; in_stock: boolean; quantity_available: boolean;
  max_quantity: number; customer_visible: boolean; product: { id: number; name: string; english_name: string | null; image: string | null; images?: string[] };
};
export type Cart = {
  items_count: number; subtotal: number; discount: number; total: number; product_carts: Line[]; cart?: { coupon_name: string | null } | null;
  payment_method?: string; payment_method_label?: string; payment_method_label_en?: string; price_review_required?: boolean; price_review_token?: string | null;
};
/** What a public page needs to know. A customer stays `in` while the server is asked again; Private.tsx reads `status`. */
type State = 'asking' | 'guest' | 'in';
type Value = {
  state: State; status: Session['status']; user: User | null; cart: Cart | null; cartFailed: boolean; signingOut: boolean;
  /** After any way of signing in: the server has already answered with this customer. */
  enter: (user: User) => void; signOut: () => Promise<void>;
  /** `emptied`: the cart is known to be empty now, so the old number goes even if the server cannot count again. */
  refresh: (options?: { emptied?: boolean }) => Promise<void>; add: (product: number, count: number) => Promise<void>;
  change: (line: Line, by: 1 | -1) => Promise<void>; remove: (line: Line) => Promise<void>;
};
const Context = createContext<Value | null>(null);

export const linePicture = (line: Line) => { const from = line.product.images?.[0] ?? line.product.image; return from ? photo(from) : null; };

/** The cart for a page that works with it: read again each time the page opens. */
export const useCart = () => useLoad(useSession().user ? mine('cart') : null, askCart, 0);
const askCart = () => api<{ data: Cart }>('/customers/cart-summary', { passive: true }).then((answer) => answer.data);

/** Who is signed in, and what is in the cart. The cookie is the credential; nothing about it is stored here. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(onCustomerSession, customerSession);
  const { user, status, generation } = session, id = user?.id ?? null;
  const [signingOut, setSigningOut] = useState(false);
  useEffect(watchCustomerSession, []);

  // The number stays while the server is asked again who is signed in. Each time it has answered, the cart is asked for again.
  const key = id === null ? null : `my:${id}:cart`;
  const { data: cart = null, failed: cartFailed } = useLoad(key, askCart);
  useEffect(() => { if (key && status === 'ready') freshen(key); }, [key, status, generation]);
  const refresh = useCallback(async ({ emptied = false } = {}) => {
    const now = mine('cart');
    if (!now) return;
    if (emptied) put<Cart>(now, () => ({ items_count: 0, subtotal: 0, discount: 0, total: 0, product_carts: [] }));
    await reload(now);
  }, []);

  // The page that sign-in opened loads its own data first.
  const pictureWaits = status === 'ready' && Boolean(user?.google_picture_waiting);
  useEffect(() => {
    if (!pictureWaits) return;
    const later = setTimeout(takeGooglePicture, 1000);
    return () => clearTimeout(later);
  }, [pictureWaits]);

  const value = useMemo<Value>(() => {
    const write = async (path: string, body: unknown) => { await api(path, { method: 'POST', body }); await refresh(); };
    return {
      state: user ? 'in' : status === 'checking' ? 'asking' : 'guest', status, user, cart, cartFailed, signingOut, refresh,
      enter: (next) => { confirmCustomer(next); notifyCustomerChange(); },
      signOut: async () => {
        setSigningOut(true);
        try {
          await api('/customers/logout', { method: 'POST' });
          forget();
          disconnectRealtime();
          clearCustomer();
          notifyCustomerChange();
        } finally { setSigningOut(false); }
      },
      add: (product, count) => write('/customers/product-carts', { product_id: product, count }),
      change: (line, by) => write(`/customers/product-carts/${by === 1 ? 'plus' : 'minus'}-one`, { product_cart_id: line.id }),
      remove: (line) => write('/customers/product-carts/delete', { product_cart_id: line.id }),
    };
  }, [user, status, cart, cartFailed, signingOut, refresh]);
  return <Context value={value}>{children}</Context>;
}

export function useSession() {
  const value = use(Context);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}
