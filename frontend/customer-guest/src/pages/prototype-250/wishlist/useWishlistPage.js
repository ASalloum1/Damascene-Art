// The wishlist page's data for the #250 variants B and C: the same requests and
// shared wishlist state as WishlistPage (variant A), returning state and codes so
// each variant writes its own copy in both languages.
import { useCallback, useEffect, useRef, useState } from 'react';
import { customerFetch } from '../../../api/customerAuth.js';
import { useApi } from '../../../context/apiContext.js';
import { mapCatalogProduct } from '../../../api/catalogApi.js';
import { replaceWishlist, setWishlisted, useWishlistState, wishlistChanges } from '../../../hooks/useWishlist.js';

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
  const [removingId, setRemovingId] = useState(null);
  const requestRef = useRef(null);

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setStatus('loading');
    // A removal that finishes before this answers is not undone by it.
    const changesAtStart = wishlistChanges();
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/wish-lists`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': 'true' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (controller.signal.aborted) return;
      const wishLists = data?.data?.wish_lists;
      if (!Array.isArray(wishLists)) throw new Error('response without data.wish_lists');
      // These rows are the customer's whole list: every heart reads them too.
      replaceWishlist(customerId, wishLists, changesAtStart, baseUrl);
      setItems(wishLists.map((row) => mapCatalogProduct(row.product)));
      setStatus('ready');
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('useWishlistPage.reload: wishlist request failed', { customerId, message: err?.message });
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
      console.error('useWishlistPage.remove: wishlist removal failed', { productId, message: err?.message });
      return false;
    } finally {
      setRemovingId(null);
    }
  };

  return { status, items: shownItems, reload, remove, removingId };
}
