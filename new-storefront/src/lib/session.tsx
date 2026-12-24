import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, photo } from './api';

export type User = { id: number; first_name: string; last_name: string };
export type Line = {
  id: number; product_id: number; count: number; current_unit_price: number; current_sum_price: number; in_stock: boolean; quantity_available: boolean;
  max_quantity: number; customer_visible: boolean; product: { id: number; name: string; english_name: string | null; image: string | null; images?: string[] };
};
export type Cart = { items_count: number; subtotal: number; discount: number; total: number; product_carts: Line[] };
type State = 'asking' | 'guest' | 'in';
type Value = {
  state: State; user: User | null; cart: Cart | null; cartFailed: boolean;
  signIn: (email: string, password: string, remember: boolean) => Promise<void>; signOut: () => Promise<void>;
  refresh: () => Promise<void>; add: (product: number, count: number) => Promise<void>;
  change: (line: Line, by: 1 | -1) => Promise<void>; remove: (line: Line) => Promise<void>;
};
const Context = createContext<Value | null>(null);
const LATER = 'z2-add-after-sign-in';

export const linePicture = (line: Line) => { const from = line.product.images?.[0] ?? line.product.image; return from ? photo(from) : null; };

/** Who is signed in, and what is in the cart. The cookie is the credential; nothing about it is stored here. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('asking');
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartFailed, setCartFailed] = useState(false);
  const signedAs = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      setCart((await api<{ data: Cart }>('/customers/cart-summary')).data);
      setCartFailed(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { signedAs.current = null; setUser(null); setCart(null); setState('guest'); } else setCartFailed(true);
    }
  }, []);

  const enter = useCallback(async (next: User) => {
    if (signedAs.current !== next.id) setCart(null);
    signedAs.current = next.id;
    setUser(next);
    setState('in');
    await refresh();
  }, [refresh]);

  // On the first visit, and again when the customer comes back to the tab, the server says who is signed in.
  useEffect(() => {
    const ask = () => api<{ data: { user: User } }>('/customers/me').then((answer) => enter(answer.data.user), (error) => {
      if (error instanceof ApiError && error.status === 401) { signedAs.current = null; setUser(null); setCart(null); }
      setState((was) => (error instanceof ApiError && error.status === 401) || was === 'asking' ? 'guest' : was);
    });
    void ask();
    const back = () => { if (!document.hidden) void ask(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [enter]);

  const add = useCallback(async (product: number, count: number) => {
    await api('/customers/product-carts', { method: 'POST', body: { product_id: product, count } });
    await refresh();
  }, [refresh]);

  const value = useMemo<Value>(() => ({
    state, user, cart, cartFailed, refresh, add,
    signIn: async (email, password, remember) => {
      const answer = await api<{ data: { user: User } }>('/customers/login', { method: 'POST', body: { email, password, remember } });
      await enter(answer.data.user);
    },
    signOut: async () => {
      await api('/customers/logout', { method: 'POST' });
      signedAs.current = null; setUser(null); setCart(null); setState('guest');
    },
    change: async (line, by) => { await api(`/customers/product-carts/${by === 1 ? 'plus' : 'minus'}-one`, { method: 'POST', body: { product_cart_id: line.id } }); await refresh(); },
    remove: async (line) => { await api('/customers/product-carts/delete', { method: 'POST', body: { product_cart_id: line.id } }); await refresh(); },
  }), [state, user, cart, cartFailed, refresh, add, enter]);
  return <Context value={value}>{children}</Context>;
}

export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}

/** A guest's "add to cart" waits here while they sign in, for this tab only. */
export const addLater = {
  keep: (product: number, count: number) => { try { sessionStorage.setItem(LATER, JSON.stringify({ product, count })); } catch { /* it is only a convenience */ } },
  take: (): { product: number; count: number } | null => {
    try { const kept = sessionStorage.getItem(LATER); sessionStorage.removeItem(LATER); return kept ? JSON.parse(kept) : null; } catch { return null; }
  },
};
