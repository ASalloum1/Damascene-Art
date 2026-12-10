import { customerFetch } from '../api/customerAuth.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { ImageIcon, Heart, ShoppingCart, Check, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { Breadcrumb } from '../components/Breadcrumb.jsx';
import { Badge } from '../components/Badge.jsx';
import { QuantitySelector } from '../components/QuantitySelector.jsx';
import { Button } from '../components/Button.jsx';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { ProductRatingSlot, ProductReviewsSlot } from '../components/reviews/ProductReviews.jsx';
import { OWN_REVIEW_ID } from '../components/reviews/reviewCopy.js';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { fetchProductReviews, fetchSimilarProducts } from '../api/catalogApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './ProductPage.module.css';

export function ProductPage({ onNavigate, onCartChange, onTitleChange, params }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { baseUrl, buildRequestInit, endpoints, selectedProductId, session } = useApi();
  const activeProductId = params?.productId ? Number(params.productId) : selectedProductId;
  const [quantity, setQuantity] = useState(1);
  const [productData, setProductData] = useState(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [addToCartMessage, setAddToCartMessage] = useState('');
  const [isAddingToWishlist, setIsAddingToWishlist] = useState(false);
  const [wishlistMessage, setWishlistMessage] = useState('');
  // Keyed by product so a list for the previous product never shows on the next one.
  const [similar, setSimilar] = useState({ productId: null, products: [] });
  const similarProducts = similar.productId === activeProductId ? similar.products : [];
  // The last finished reviews request, keyed like the similar products:
  // { productId, key, status: 'ready' | 'error', summary, reviews }.
  const [reviewsLoad, setReviewsLoad] = useState({ productId: null, key: null, status: 'loading', summary: null, reviews: [] });
  const [reviewsKey, setReviewsKey] = useState(0);
  const reviewsCurrent = reviewsLoad.productId === activeProductId && reviewsLoad.key === reviewsKey;
  // The header rating and the reviews section read this one load (ADR 0031).
  const reviews = reviewsCurrent ? reviewsLoad : { status: 'loading', summary: null, reviews: [] };
  const thumbnailsRef = useRef(null);

  const isLoggedIn = Boolean(session.user);
  const customerKey = session.user?.id ?? 'guest';

  const fetchProductDetails = useCallback(async (signal) => {
    if (!activeProductId) {
      setError('No product selected');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const apiUrl = `${baseUrl}${endpoints.productDetails}`;

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ product_id: activeProductId }),
        signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `API Error: ${response.status}`);
      }

      const data = await response.json();
      if (signal.aborted) return;

      // Map API response
      const product = data.data.product;

      setProductData({
        id: product.id,
        name: product.name,
        price: parseFloat(product.new_price),
        oldPrice: parseFloat(product.old_price),
        images: (Array.isArray(product.images) && product.images.length
          ? product.images
          : [product.image]
        ).map(resolveImageUrl).filter(Boolean),
        rating: parseFloat(product.average_rate),
        category: product.category.name,
        inStock: product.amount > 0,
        amount: product.amount,
      });
      onTitleChange?.(product.name);
      setActiveImageIdx(0);
    } catch (err) {
      if (signal.aborted) return;
      setError(err.message || 'Failed to load product details');
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [activeProductId, baseUrl, endpoints, onTitleChange]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchProductDetails(controller.signal);
    return () => controller.abort();
  }, [fetchProductDetails]);

  useEffect(() => {
    if (!activeProductId) return undefined;
    const controller = new AbortController();
    fetchSimilarProducts(baseUrl, activeProductId, controller.signal)
      .then((products) => setSimilar({ productId: activeProductId, products }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        // The section is a suggestion: without it the page still works, so it stays hidden.
        console.error('ProductPage: similar products request failed', { productId: activeProductId, status: err?.status });
        setSimilar({ productId: activeProductId, products: [] });
      });
    return () => controller.abort();
  }, [activeProductId, baseUrl]);

  useEffect(() => {
    if (!activeProductId) return undefined;
    const controller = new AbortController();
    fetchProductReviews(baseUrl, activeProductId, controller.signal)
      .then(({ summary, reviews }) => {
        setReviewsLoad({ productId: activeProductId, key: reviewsKey, status: 'ready', summary, reviews });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('ProductPage: reviews request failed', { productId: activeProductId, status: err?.status });
        setReviewsLoad({ productId: activeProductId, key: reviewsKey, status: 'error', summary: null, reviews: [] });
      });
    return () => controller.abort();
  }, [activeProductId, baseUrl, reviewsKey]);

  const reloadReviews = useCallback(() => setReviewsKey((key) => key + 1), []);

  const handleAddToCart = async () => {
    if (!selectedProductId) {
      setAddToCartMessage('خطأ: لم يتم تحديد المنتج');
      return;
    }

    setIsAddingToCart(true);
    setAddToCartMessage('');

    try {
      const cartUrl = `${baseUrl}/api/customers/product-carts`;
      const response = await customerFetch(
        cartUrl,
        buildRequestInit({
          method: 'POST',

          body: JSON.stringify({
            product_id: selectedProductId,
            count: quantity,
          }),
        }),
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `خطأ: ${response.status}`);
      }

      await response.json();
      onCartChange?.();
      setAddToCartMessage('✓ تم إضافة المنتج للسلة بنجاح');

      // Reset quantity after successful add
      setTimeout(() => {
        setQuantity(1);
        setAddToCartMessage('');
      }, 2000);
    } catch (err) {
      setAddToCartMessage(`خطأ: ${err.message}`);
    } finally {
      setIsAddingToCart(false);
    }
  };

  const handleAddToWishlist = async () => {
    if (!selectedProductId) {
      setWishlistMessage('خطأ: لم يتم تحديد المنتج');
      return;
    }

    setIsAddingToWishlist(true);
    setWishlistMessage('');

    try {
      const wishlistUrl = `${baseUrl}/api/customers/wish-lists`;
      const response = await customerFetch(
        wishlistUrl,
        buildRequestInit({
          method: 'POST',

          body: JSON.stringify({
            product_id: selectedProductId,
          }),
        }),
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `خطأ: ${response.status}`);
      }

      await response.json();
      setWishlistMessage('✓ تم إضافة المنتج للمفضلة بنجاح');

      // Clear message after 2 seconds
      setTimeout(() => {
        setWishlistMessage('');
      }, 2000);
    } catch (err) {
      setWishlistMessage(`خطأ: ${err.message}`);
    } finally {
      setIsAddingToWishlist(false);
    }
  };

  // Thumbnail keyboard navigation: ArrowLeft / ArrowRight (RTL-aware), Home, End
  const handleThumbnailsKeyDown = (e) => {
    if (!productData?.images?.length) return;
    const isRTL = document.documentElement.dir === 'rtl' ||
      getComputedStyle(thumbnailsRef.current || document.body).direction === 'rtl';
    const last = productData.images.length - 1;

    let next = activeImageIdx;
    if (e.key === 'ArrowRight') {
      next = isRTL ? activeImageIdx - 1 : activeImageIdx + 1;
    } else if (e.key === 'ArrowLeft') {
      next = isRTL ? activeImageIdx + 1 : activeImageIdx - 1;
    } else if (e.key === 'Home') {
      next = 0;
    } else if (e.key === 'End') {
      next = last;
    } else {
      return;
    }
    e.preventDefault();
    next = Math.max(0, Math.min(last, next));
    setActiveImageIdx(next);
    // Move focus to the new active thumb
    const buttons = thumbnailsRef.current?.querySelectorAll('button');
    buttons?.[next]?.focus();
  };

  if (isLoading) {
    return (
      <div className={styles.page}>
        <div className={styles.productGrid} aria-busy="true" aria-label="جاري تحميل المنتج">
          <div>
            <Skeleton variant="image" height="400px" />
          </div>
          <div className={styles.skeletonStack}>
            <Skeleton variant="row" width="60%" height="32px" />
            <Skeleton variant="row" width="40%" height="20px" />
            <Skeleton variant="row" width="50%" height="28px" />
            <Skeleton variant="card" height="120px" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !productData) {
    return (
      <div className={styles.page}>
        <EmptyState
          icon={AlertCircle}
          title="تعذّر تحميل المنتج"
          description={error || 'يرجى المحاولة مرة أخرى'}
          actionLabel="إعادة المحاولة"
          onAction={fetchProductDetails}
        />
      </div>
    );
  }

  const breadcrumbItems = [
    { label: 'الرئيسية', pageId: 'home' },
    { label: 'المتجر', pageId: 'shop' },
    { label: productData.category, pageId: 'category' },
    { label: productData.name, pageId: null },
  ];

  return (
    <div className={styles.page}>
      <Breadcrumb items={breadcrumbItems} onNavigate={onNavigate} />

      <div className={styles.productGrid}>
        {/* ── Gallery ── */}
        <div
          className={styles.gallerySurface}
          role="region"
          aria-label={english ? 'Product images' : 'صور المنتج'}
          lang={english ? 'en' : 'ar'}
          dir={english ? 'ltr' : 'rtl'}
          data-auth-theme={preferences.theme}
        >
          <div className={styles.mainImage}>
            {productData.images.length > 0 ? (
              <img
                data-testid="product-gallery-primary"
                src={productData.images[activeImageIdx]}
                alt={productData.name}
                loading="eager"
                decoding="async"
                className={styles.mainImageImg}
              />
            ) : (
              <ImageIcon size={80} />
            )}
          </div>
          {productData.images.length > 1 && (
            <div
              className={styles.thumbnails}
              ref={thumbnailsRef}
              onKeyDown={handleThumbnailsKeyDown}
              role="tablist"
              aria-label={english ? 'Product images' : 'صور المنتج'}
            >
              {productData.images.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  onClick={() => setActiveImageIdx(i)}
                  aria-label={english ? `Image ${i + 1}` : `صورة ${i + 1}`}
                  aria-selected={i === activeImageIdx}
                  role="tab"
                  tabIndex={i === activeImageIdx ? 0 : -1}
                  className={i === activeImageIdx ? styles.thumbActive : styles.thumb}
                >
                  <img
                    src={src}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className={styles.thumbImg}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Details ── */}
        <div>
          <div className={styles.badgeWrap}>
            {productData.inStock ? (
              <Badge text="متوفر" variant="primary" />
            ) : (
              <Badge text="غير متوفر" variant="sale" />
            )}
          </div>

          <h1 className={styles.productTitle}>{productData.name}</h1>

          <div className={styles.ratingWrap}>
            <ProductRatingSlot reviews={reviews} />
          </div>

          <div className={styles.priceBlock}>
            <span className={styles.price}>{productData.price} $</span>
            <span className={styles.oldPrice}>{productData.oldPrice} $</span>
          </div>

          <div className={styles.actions}>
            <QuantitySelector value={quantity} onChange={setQuantity} />
            <Button
              variant="primary"
              icon={<ShoppingCart size={16} />}
              onClick={handleAddToCart}
              disabled={isAddingToCart}
            >
              {isAddingToCart ? 'جاري الإضافة...' : 'أضف للسلة'}
            </Button>
            <Button
              variant="outline"
              icon={<Heart size={16} />}
              onClick={handleAddToWishlist}
              disabled={isAddingToWishlist}
            >
              {isAddingToWishlist ? 'جاري الإضافة...' : 'أضف للمفضلة'}
            </Button>
          </div>

          {addToCartMessage && (
            <p
              className={
                addToCartMessage.includes('خطأ')
                  ? styles.statusError
                  : styles.statusSuccess
              }
              role="status"
              aria-live="polite"
            >
              {addToCartMessage}
            </p>
          )}

          {wishlistMessage && (
            <p
              className={
                wishlistMessage.includes('خطأ')
                  ? styles.statusError
                  : styles.statusSuccess
              }
              role="status"
              aria-live="polite"
            >
              {wishlistMessage}
            </p>
          )}

          <p className={styles.availability}>
            <Check size={16} />
            {productData.inStock ? 'متوفر — يُشحن خلال ٣-٥ أيام عمل' : 'غير متوفر حالياً'}
          </p>
        </div>
      </div>

      {/* ── Reviews (#96, approved variant B) ── */}
      <ProductReviewsSlot
        key={`${activeProductId}:${customerKey}`}
        productId={activeProductId}
        reviews={reviews}
        onReload={reloadReviews}
        isLoggedIn={isLoggedIn}
        onSignIn={() => onNavigate?.('login', null, {
          returnTo: { pageId: 'product', params: { productId: String(activeProductId) }, hash: OWN_REVIEW_ID },
        })}
      />

      {/* ── Related Products ── */}
      {similarProducts.length > 0 ? (
        <section className={styles.related} aria-label="منتجات مشابهة">
          <SectionHeader title="منتجات مشابهة" />
          <div className={styles.relatedGrid}>
            {similarProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onNavigate={() => onNavigate?.('product', { productId: product.id })}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default ProductPage;
