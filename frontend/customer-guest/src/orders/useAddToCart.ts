import { useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, type Piece } from '../lib/api';
import { customerSession, isSignedIn } from '../lib/customer';
import { put, reload } from '../lib/load';
import { useSession } from '../lib/session';

export type Adding = {
  count: number; choose: (count: number) => void;
  step: 'ready' | 'busy' | 'added'; add: () => void;
  /** Why the product did not go into the cart (`CartAnswer` in limits.tsx words it). */
  refusal: unknown;
  /** For the sentence that stays when the button goes, because the product sold out or left the shop: it takes the focus. */
  news: RefObject<HTMLParagraphElement | null>;
};

/** The button that puts a product into the cart, on its own page and beside a picture of it. `from`: where a customer whose session is over comes back to, if they do not sign in for the cart. */
export function useAddToCart(product: number, from: string): Adding {
  const { add: addToCart } = useSession(), go = useNavigate();
  const [count, setCount] = useState(1);
  const [step, setStep] = useState<Adding['step']>('ready');
  const running = useRef(false); // a second press before the answer does nothing, even in the same moment
  const [refusal, setRefusal] = useState<unknown>(null);
  const news = useRef<HTMLParagraphElement>(null), [lost, setLost] = useState(0);
  useEffect(() => { if (lost) news.current?.focus(); }, [lost]);
  const noMore = () => setLost((times) => times + 1);

  const change = (part: Partial<Piece>) => { put<Piece>(`piece:${product}`, (now) => ({ ...now, ...part })); put<Piece[]>('pieces', (all) => all.map((one) => (one.id === product ? { ...one, ...part } : one))); };
  const send = async () => {
    setRefusal(null);
    const signIn = () => void go('/login', { state: { from, add: { product, count } } });
    setStep('busy');
    // A press right after the page opened comes before the server has said who is signed in.
    if (!(await isSignedIn())) { if (customerSession().status === 'ready') signIn(); else { setStep('ready'); setRefusal('nobody knows'); } return; }
    try {
      await addToCart(product, count);
      setStep('added'); setCount(1);
      return;
    } catch (error) {
      setStep('ready');
      const { code, status, body } = error instanceof ApiError ? error : { code: null, status: 0, body: {} };
      if (status === 401) { signIn(); return; }
      setRefusal(error);
      if (code === 'sold_out') { change({ in_stock: false }); noMore(); }
      if (code === 'product_unavailable') { void reload(`piece:${product}`); noMore(); } // the store hid it: the page says so
      if (code === 'cart_quantity_limit' && Number.isInteger(body.max_quantity)) { const limit = body.max_quantity as number; change({ max_quantity: limit }); setCount((now) => Math.min(now, limit)); }
    }
  };
  const add = async () => {
    if (running.current || step === 'busy') return;
    running.current = true;
    await send();
    running.current = false;
  };
  return { count, choose: (next) => { setCount(next); setStep('ready'); setRefusal(null); }, step, add: () => void add(), refusal, news };
}
