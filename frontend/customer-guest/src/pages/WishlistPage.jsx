import { customerFetch } from '../api/customerAuth.js';
import { useCallback, useState, useEffect, useRef } from 'react';
import { Heart } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { mapCatalogProduct } from '../api/catalogApi.js';
import { replaceWishlist, setWishlisted, useWishlistState, wishlistChanges } from '../hooks/useWishlist.js';
import styles from './WishlistPage.module.css';
import { lazy } from 'react';
import { createVariantPage } from '../prototype/createVariantPage.jsx';

// Variant A: the current page, unchanged (#250 prototype).
function WishlistPageA({ onNavigate }) {
  const { baseUrl, session } = useApi();
  const customerId = session.user?.id ?? null;
  const wishlist = useWishlistState();
  const [wishlistItems, setWishlistItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState(null);
  const [removeError, setRemoveError] = useState('');
  const wishlistRequestRef = useRef(null);

  const fetchWishlist = useCallback(async () => {
    wishlistRequestRef.current?.abort();
    const controller = new AbortController();
    wishlistRequestRef.current = controller;
    setIsLoading(true);
    setError('');
    // A removal that finishes before this answers is not undone by it.
    const changesAtStart = wishlistChanges();

    try {
      const response = await customerFetch(`${baseUrl}/api/customers/wish-lists`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `خطأ: ${response.status}`);
      }

      const data = await response.json();
      if (controller.signal.aborted) return;

      const wishLists = data?.data?.wish_lists;
      if (!Array.isArray(wishLists)) throw new Error('فشل تحميل قائمة المفضلة');
      // These rows are the customer's whole list: every heart reads them too.
      replaceWishlist(customerId, wishLists, changesAtStart, baseUrl);
      setWishlistItems(wishLists.map((row) => mapCatalogProduct(row.product)));
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err.message || 'فشل تحميل قائمة المفضلة');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        if (wishlistRequestRef.current === controller) wishlistRequestRef.current = null;
      }
    }
  }, [baseUrl, customerId]);

  useEffect(() => {
    void fetchWishlist();
    return () => wishlistRequestRef.current?.abort();
  }, [fetchWishlist]);

  // A product removed here or from its card heart leaves the list at once.
  const shownItems = wishlist.owner === customerId && wishlist.status === 'ready'
    ? wishlistItems.filter((product) => wishlist.rows[product.id] != null)
    : wishlistItems;

  const handleRemove = async (productId) => {
    if (removingId) return;
    setRemovingId(productId);
    setRemoveError('');
    try {
      await setWishlisted(baseUrl, productId, false);
    } catch (err) {
      console.error('WishlistPage.handleRemove: wishlist removal failed', { productId, message: err?.message });
      setRemoveError('تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.');
    } finally {
      setRemovingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <SectionHeader title="قائمة المفضلة" subtitle="المنتجات التي نالت إعجابكم" />
        <div className={styles.grid}>
          <Skeleton variant="card" count={6} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.container}>
        <SectionHeader title="قائمة المفضلة" subtitle="المنتجات التي نالت إعجابكم" />
        <EmptyState
          icon={Heart}
          title="تعذّر تحميل قائمة المفضلة"
          description={error}
          actionLabel="إعادة المحاولة"
          onAction={fetchWishlist}
        />
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <SectionHeader title="قائمة المفضلة" subtitle="المنتجات التي نالت إعجابكم" />

      {removeError ? <p className={styles.removeError} role="alert">{removeError}</p> : null}

      {shownItems.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="معرض تفضيلاتكم فارغ حالياً"
          description="قد تجدون ضالتكم في مجموعتنا المختارة من الموزاييك والصدف. احفظوا المنتجات التي تلامس ذوقكم لتجدوها هنا دائماً."
          actionLabel="استكشاف المجموعة"
          onAction={() => onNavigate?.('shop')}
        />
      ) : (
        <div className={styles.grid}>
          {shownItems.map((product) => (
            <div key={product.id} className={styles.cardWrap}>
              <ProductCard
                product={product}
                onNavigate={() => onNavigate?.('product', { productId: product.id })}
              />
              <Button
                variant="outline"
                size="sm"
                icon={<Heart size={14} fill="currentColor" />}
                onClick={() => handleRemove(product.id)}
                disabled={removingId === product.id}
                ariaLabel={`إزالة ${product.name} من المفضلة`}
                full
              >
                إزالة من المفضلة
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// PROTOTYPE ONLY (#250): ?variant=A|B|C picks the design; the switcher shows in development.
const WishlistPageVariants = createVariantPage('wishlist', [
  { key: 'A', name: { ar: 'الشبكة الحالية', en: 'Current grid' }, Component: WishlistPageA },
  { key: 'B', name: { ar: 'قائمة صفوف', en: 'Row list' }, Component: lazy(() => import('./prototype-250/wishlist/WishlistB.jsx')) },
  { key: 'C', name: { ar: 'معرض', en: 'Gallery' }, Component: lazy(() => import('./prototype-250/wishlist/WishlistC.jsx')) },
], { states: true });

export function WishlistPage(props) {
  return <WishlistPageVariants {...props} />;
}

export default WishlistPage;
