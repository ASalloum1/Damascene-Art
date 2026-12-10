import { customerFetch } from '../api/customerAuth.js';
import { useCallback, useState, useEffect, useRef } from 'react';
import { Heart } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './WishlistPage.module.css';

export function WishlistPage({ onNavigate }) {
  const { baseUrl } = useApi();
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

      // Transform wish_lists into products format for ProductCard
      const transformedItems = data.data.wish_lists.map((item) => {
        return {
          id: item.product.id,
          name: item.product.name,
          category: item.product.category_id,
          price: parseFloat(item.product.new_price),
          oldPrice: parseFloat(item.product.old_price),
          rating: parseFloat(item.product.average_rate),
          image: resolveImageUrl(item.product.image),
          wishlistId: item.id, // Store wishlist entry id for delete operations
        };
      });

      setWishlistItems(transformedItems);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err.message || 'فشل تحميل قائمة المفضلة');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        if (wishlistRequestRef.current === controller) wishlistRequestRef.current = null;
      }
    }
  }, [baseUrl]);

  useEffect(() => {
    void fetchWishlist();
    return () => wishlistRequestRef.current?.abort();
  }, [fetchWishlist]);

  const handleRemove = async (wishlistId) => {
    if (!wishlistId || removingId) return;
    setRemovingId(wishlistId);
    setRemoveError('');
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/wish-lists/${wishlistId}`, { method: 'DELETE' });
      // 404: the row is already gone (removed in another tab), so drop it here too.
      if (!response.ok && response.status !== 404) throw new Error(`status ${response.status}`);
      setWishlistItems((prev) => prev.filter((p) => p.wishlistId !== wishlistId));
    } catch (err) {
      console.error('WishlistPage.handleRemove: wishlist removal failed', { wishlistId, message: err?.message });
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

      {wishlistItems.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="معرض تفضيلاتكم فارغ حالياً"
          description="قد تجدون ضالتكم في مجموعتنا المختارة من الموزاييك والصدف. احفظوا المنتجات التي تلامس ذوقكم لتجدوها هنا دائماً."
          actionLabel="استكشاف المجموعة"
          onAction={() => onNavigate?.('shop')}
        />
      ) : (
        <div className={styles.grid}>
          {wishlistItems.map((product) => (
            <div key={product.id} className={styles.cardWrap}>
              <ProductCard
                product={product}
                onNavigate={() => onNavigate?.('product', { productId: product.id })}
              />
              <Button
                variant="outline"
                size="sm"
                icon={<Heart size={14} fill="currentColor" />}
                onClick={() => handleRemove(product.wishlistId)}
                disabled={removingId === product.wishlistId}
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

export default WishlistPage;
