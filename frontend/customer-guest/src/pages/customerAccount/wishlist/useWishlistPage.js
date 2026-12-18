// The wishlist page's data for the #250 variants B and C: the same requests and
// shared wishlist state as WishlistPage (variant A), returning state and codes so
// each variant writes its own copy in both languages.
import { useCallback, useEffect, useRef, useState } from 'react';
import { customerFetch } from '../../../api/customerAuth.js';
import { customerErrorMessage, readCustomerResponse } from '../../../utils/customerApi.js';
import { useApi } from '../../../context/apiContext.js';
import { mapCatalogProduct } from '../../../api/catalogApi.js';
import { replaceWishlist, setWishlisted, useWishlistState, wishlistChanges } from '../../../hooks/useWishlist.js';

export async function loadWishlist(baseUrl, customerId, signal) {
  // A removal that finishes before this answers is not undone by it.
  const changesAtStart = wishlistChanges();
  const response = await customerFetch(`${baseUrl}/api/customers/wish-lists`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
    signal,
  });
  const data = await readCustomerResponse(response);
  signal.throwIfAborted();
  const wishLists = data?.data?.wish_lists;
  if (!Array.isArray(wishLists)) throw new Error('response without data.wish_lists');
  // These rows are the customer's whole list: every heart reads them too.
  replaceWishlist(customerId, wishLists, changesAtStart, baseUrl);
  return wishLists.map((row) => mapCatalogProduct(row.product));
}

/**
 * @returns {{ status: 'loading' | 'error' | 'ready', items: object[], reload: () => Promise<void>,
 *   remove: (productId: number) => Promise<boolean>, removingId: number | null }}
 */
export function useWishlistPage() {
  const { baseUrl, session } = useApi();
  const customerId = session.user?.id ?? null;
  const wishlist = useWishlistState();
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState(null);
  const requestRef = useRef(null);

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setStatus('loading');
    try {
      const products = await loadWishlist(baseUrl, customerId, controller.signal);
      if (controller.signal.aborted) return;
      setItems(products);
      setStatus('ready');
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('useWishlistPage.reload: wishlist request failed', { customerId, status: err?.status });
      setError(customerErrorMessage(err));
      setStatus('error');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, [baseUrl, customerId]);

  useEffect(() => {
    void reload();
    return () => requestRef.current?.abort();
  }, [reload]);

  // A product removed here or from its card heart leaves the list at once.
  const shownItems = wishlist.owner === customerId && wishlist.status === 'ready'
    ? items.filter((product) => wishlist.rows[product.id] != null)
    : items;

  const remove = async (productId) => {
    if (removingId) return false;
    setRemovingId(productId);
    try {
      await setWishlisted(baseUrl, productId, false);
      return true;
    } catch (err) {
      console.error('useWishlistPage.remove: wishlist removal failed', { productId, status: err?.status });
      return false;
    } finally {
      setRemovingId(null);
    }
  };

  return { status, error, items: shownItems, reload, remove, removingId };
}
