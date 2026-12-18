import { formatCurrency } from '../utils/currency.js';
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
import { categoryLabel, fetchProductReviews, fetchSimilarProducts, mapCatalogProduct } from '../api/catalogApi.js';
import { useWishlistToggle } from '../hooks/useWishlist.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './ProductPage.module.css';

export function ProductPage({ onNavigate, onCartChange, onNotFound, onTitleChange, params }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { baseUrl, buildRequestInit, endpoints, selectedProductId, session } = useApi();
  const activeProductId = params?.productId ? Number(params.productId) : selectedProductId;
  const [quantity, setQuantity] = useState(1);
  const [productData, setProductData] = useState(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  // The page shows one Arabic message for every failure; the details go to the console.
  const [loadFailed, setLoadFailed] = useState(false);
  // «إعادة المحاولة» asks for the product again by changing this key.
  const [detailsKey, setDetailsKey] = useState(0);
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [addToCartMessage, setAddToCartMessage] = useState('');
  const wishlist = useWishlistToggle(activeProductId);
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
      console.error('ProductPage.fetchProductDetails: no product id to load');
      setLoadFailed(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadFailed(false);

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

      // A hidden product (its category inactive, for one) is not found: the app's 404 page (#324).
      if (response.status === 404) {
        onNotFound?.();
        return;
      }
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `API Error: ${response.status}`);
      }

      const data = await response.json();
      if (signal.aborted) return;

      const product = data.data.product;
      // Price, old price and category follow the same rule as every product card.
      const card = mapCatalogProduct(product);

      setProductData({
        id: product.id,
        name: product.name,
        price: card.price,
        oldPrice: card.oldPrice,
        images: (Array.isArray(product.images) && product.images.length
          ? product.images
          : [product.image]
        ).map(resolveImageUrl).filter(Boolean),
        rating: card.rating,
        category: card.cat,
        categoryEnglish: card.catEnglish,
        categoryId: card.categoryId,
        inStock: product.amount > 0,
        amount: product.amount,
      });
      onTitleChange?.(product.name);
      setActiveImageIdx(0);
    } catch (err) {
      if (signal.aborted) return;
      console.error('ProductPage.fetchProductDetails: product request failed', { productId: activeProductId, message: err?.message });
      setLoadFailed(true);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [activeProductId, baseUrl, endpoints, onNotFound, onTitleChange]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchProductDetails(controller.signal);
    return () => controller.abort();
  }, [fetchProductDetails, detailsKey]);

  const reloadDetails = useCallback(() => setDetailsKey((key) => key + 1), []);
  // A visitor signs in first and comes back to this product, as the review button does.
  const signInForProduct = () => onNavigate?.('login', null, {
    returnTo: { pageId: 'product', params: { productId: String(activeProductId) } },
  });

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
    if (!activeProductId) return;
    if (!isLoggedIn) {
      signInForProduct();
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
            product_id: activeProductId,
            count: quantity,
          }),
        }),
      );

      if (response.status === 401) {
        signInForProduct();
        return;
      }
      if (!response.ok) throw new Error(`status ${response.status}`);

      await response.json();
      onCartChange?.();
      setAddToCartMessage('✓ تم إضافة المنتج للسلة بنجاح');

      // Reset quantity after successful add
      setTimeout(() => {
        setQuantity(1);
        setAddToCartMessage('');
      }, 2000);
    } catch (err) {
      console.error('ProductPage.handleAddToCart: cart add failed', { productId: activeProductId, quantity, message: err?.message });
      setAddToCartMessage('خطأ: تعذّرت إضافة المنتج إلى السلة، حاول مرة أخرى.');
    } finally {
      setIsAddingToCart(false);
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

  if (loadFailed || !productData) {
    return (
      <div className={styles.page}>
        <EmptyState
          icon={AlertCircle}
          title="تعذّر تحميل المنتج"
          description="حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل"
          actionLabel="إعادة المحاولة"
          onAction={reloadDetails}
        />
      </div>
    );
  }

  const categoryName = categoryLabel({ name: productData.category, englishName: productData.categoryEnglish }, english);
  const inStockLabel = english ? 'In stock' : 'متوفر';
  const unavailableLabel = english ? 'Currently unavailable' : 'غير متوفر حالياً';
  const breadcrumbItems = [
    { label: 'الرئيسية', pageId: 'home' },
    { label: 'المتجر', pageId: 'shop' },
    {
      label: categoryName,
      isolate: true,
      pageId: 'category',
      params: productData.categoryId ? { categoryId: productData.categoryId, categoryName } : undefined,
    },
    { label: productData.name, pageId: null, isolate: true },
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
          <div className={styles.badgeWrap} dir={english ? 'ltr' : 'rtl'}>
            {productData.inStock ? (
              <Badge text={inStockLabel} variant="primary" />
            ) : (
              <Badge text={english ? 'Out of stock' : 'غير متوفر'} variant="sale" />
            )}
          </div>

          <h1 className={styles.productTitle}><bdi>{productData.name}</bdi></h1>

          <div className={styles.ratingWrap}>
            <ProductRatingSlot reviews={reviews} />
          </div>

          <div className={styles.priceBlock}>
            <span className={styles.price}><bdi dir="ltr">{formatCurrency(productData.price)}</bdi></span>
            {productData.oldPrice != null ? (
              <span className={styles.oldPrice}><bdi dir="ltr">{formatCurrency(productData.oldPrice)}</bdi></span>
            ) : null}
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
              icon={<Heart size={16} fill={wishlist.saved ? 'currentColor' : 'none'} />}
              onClick={() => void wishlist.toggle()}
              disabled={wishlist.busy}
              aria-pressed={wishlist.saved}
            >
              {wishlist.saved ? 'في المفضلة' : 'أضف للمفضلة'}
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

          <p className={styles.availability} dir={english ? 'ltr' : 'rtl'}>
            <Check size={16} />
            {productData.inStock ? inStockLabel : unavailableLabel}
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
