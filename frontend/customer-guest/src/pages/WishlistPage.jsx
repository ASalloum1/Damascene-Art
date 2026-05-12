import { useState, useEffect } from 'react';
import { Heart } from 'lucide-react';
import { useApi } from '../context/ApiContext.jsx';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './WishlistPage.module.css';

export function WishlistPage({ onNavigate }) {
  const { baseUrl, bearerToken } = useApi();
  const [wishlistItems, setWishlistItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState(null);

  useEffect(() => {
    fetchWishlist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchWishlist = async () => {
    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${baseUrl}/api/customers/wish-lists`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
          'Authorization': `Bearer ${bearerToken}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `خطأ: ${response.status}`);
      }

      const data = await response.json();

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
      setError(err.message || 'فشل تحميل قائمة المفضلة');
    } finally {
      setIsLoading(false);
    }
  };

  // TODO(backend follow-up): wishlist DELETE endpoint not present in customer-guest API today.
  // For now we toggle locally (optimistic UI). When the backend exposes a delete route,
  // wire it here without changing the call signature.
  const handleRemove = (wishlistId) => {
    if (!wishlistId) return;
    setRemovingId(wishlistId);
    setWishlistItems((prev) => prev.filter((p) => p.wishlistId !== wishlistId));
    setRemovingId(null);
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

      {wishlistItems.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="معرض تفضيلاتكم فارغ حالياً"
          description="قد تجدون ضالتكم في مجموعتنا المختارة من الموزاييك والصدف. احفظوا القطع التي تلامس ذوقكم لتجدوها هنا دائماً."
          actionLabel="استكشاف المجموعة"
          onAction={() => onNavigate?.('shop')}
        />
      ) : (
        <div className={styles.grid}>
          {wishlistItems.map((product) => (
            <div key={product.id} className={styles.cardWrap}>
              <ProductCard
                product={product}
                onNavigate={() => onNavigate?.('product')}
              />
              <Button
                variant="outline"
                size="sm"
                icon={<Heart size={14} fill="currentColor" />}
                onClick={() => handleRemove(product.wishlistId)}
                disabled={removingId === product.wishlistId}
                ariaLabel="إزالة من المفضلة"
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
