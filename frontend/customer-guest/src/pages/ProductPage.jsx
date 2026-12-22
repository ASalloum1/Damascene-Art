import { customerFetch } from '../api/customerAuth.js';
import { useState, useEffect, useEffectEvent, useCallback, useRef } from 'react';
import { ImageIcon, Heart, ShoppingCart, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { Breadcrumb } from '../components/Breadcrumb.jsx';
import { QuantitySelector } from '../components/QuantitySelector.jsx';
import { CartLimitRefusal, StockRefusal } from '../components/OrderLimitHint.jsx';
import { Button } from '../components/Button.jsx';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { ProductRatingSlot, ProductReviewsSlot } from '../components/reviews/ProductReviews.jsx';
import { OWN_REVIEW_ID } from '../components/reviews/reviewCopy.js';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { categoryLabel, fetchProductReviews, fetchSimilarProducts, mapCatalogProduct } from '../api/catalogApi.js';
import { useWishlistToggle } from '../hooks/useWishlist.js';
import { useToast } from '../components/toastContext.js';
import { customerErrorMessage, readCustomerResponse, refusedField } from '../utils/customerApi.js';
import { cartCopy } from '../utils/cartCopy.js';
import { galleryImages } from '../utils/imageUrl.js';
import { useAccountLanguage } from './customerAccount/format.js';
import ProductDetails from './ProductDetails.jsx';
import SoldOutDetails from './SoldOutDetails.jsx';
import PrototypeSwitcher from '../components/PrototypeSwitcher.jsx';
import { usePrototypeVariant } from '../components/usePrototypeVariant.js';
import ProductGallery from './ProductGallery.jsx';
import styles from './ProductPage.module.css';

// PROTOTYPE (#375): the sold-out product's layout.
const PAGE_VARIANTS = {
  ar: { A: 'صندوق فيه الجملة والزر', B: 'جملة وزر بلا صندوق', C: 'أسطر مثل صفحة المنتج' },
  en: { A: 'Sentence and button in the box', B: 'No box', C: 'Rows like the product page' },
};

export function ProductPage({ params, ...props }) {
  const { selectedProductId } = useApi();
  const id = params?.productId ? Number(params.productId) : selectedProductId;
  return <ProductView key={id} activeProductId={id} {...props} />;
}

function ProductView({ onNavigate, onCartChange, onNotFound, onTitleChange, activeProductId }) {
  const { theme, english, dir } = useAccountLanguage();
  const { baseUrl, buildRequestInit, endpoints, session } = useApi();
  const [variant, setVariant] = usePrototypeVariant('product-variant');
  const [quantity, setQuantity] = useState(1);
  const [productData, setProductData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  // «إعادة المحاولة» asks for the product again by changing this key.
  const [detailsKey, setDetailsKey] = useState(0);
  const { showToast } = useToast();
  const [cart, setCart] = useState({ status: 'idle' });
  const adding = useRef(false);
  const isAddingToCart = cart.status === 'pending';
  const canAdd = productData?.inStock && quantity <= productData.maxQuantity && !isAddingToCart;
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

      if (signal.aborted) return;
      // Hidden products return 404. A missing ID fails the details endpoint's exists rule.
      if (response.status === 404 || response.status === 422) {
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
        description: product.details?.trim() || null,
        englishName: card.englishName,
        price: card.price,
        oldPrice: card.oldPrice,
        images: galleryImages(product),
        rating: card.rating,
        category: card.cat,
        categoryEnglish: card.catEnglish,
        categoryId: card.categoryId,
        inStock: card.inStock,
        maxQuantity: product.max_quantity ?? 0,
      });
    } catch (err) {
      if (signal.aborted) return;
      console.error('ProductPage.fetchProductDetails: product request failed', { productId: activeProductId, message: err?.message });
      setLoadFailed(true);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [activeProductId, baseUrl, endpoints, onNotFound]);

  const name = english && productData?.englishName || productData?.name;
  useEffect(() => {
    if (name) onTitleChange?.(name);
  }, [name, onTitleChange]);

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

  // After a 401 the old navigation callback still sees a signed-in customer.
  const redirectExpiredSession = useEffectEvent(signInForProduct);
  useEffect(() => {
    if (cart.status === 'expired' && !isLoggedIn) redirectExpiredSession();
  }, [cart.status, isLoggedIn]);

  useEffect(() => {
    if (cart.status !== 'success') return;
    const timer = setTimeout(() => setCart({ status: 'idle' }), 2000);
    return () => clearTimeout(timer);
  }, [cart.status]);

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
    if (!canAdd || adding.current) return;
    if (!isLoggedIn) {
      signInForProduct();
      return;
    }

    adding.current = true;
    setCart({ status: 'pending' });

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
        setCart({ status: 'expired' });
        return;
      }
      const body = await readCustomerResponse(response, cartCopy);
      if (!body?.data?.product_cart?.id) throw new Error('Missing product cart row');
      onCartChange?.();
      setQuantity(1);
      setCart({ status: 'success' });
    } catch (err) {
      const code = err.body?.code;
      console.error('ProductPage.handleAddToCart: cart add failed', { productId: activeProductId, quantity, status: err.status });
      const message = customerErrorMessage(err, cartCopy);
      if (code === 'sold_out' || code === 'product_unavailable') {
        setProductData((current) => ({ ...current, inStock: false }));
      } else if (code === 'cart_quantity_limit' && Number.isInteger(err.body.max_quantity)) {
        setProductData((current) => ({ ...current, maxQuantity: err.body.max_quantity }));
        setQuantity((current) => Math.min(current, err.body.max_quantity));
      }
      if (code === 'sold_out' || code === 'insufficient_stock') {
        setCart({ status: 'shortage', code });
        return;
      }
      if (refusedField(err, ['count']) || code === 'cart_quantity_limit') {
        setCart({ status: 'invalid', message, code, cartCount: err.body?.cart_count });
        return;
      }
      setCart({ status: 'idle' });
      showToast({ type: 'error', message, dismissLabel: english ? 'Close' : 'إغلاق الإشعار' });
    } finally {
      adding.current = false;
    }
  };

  // A route change renders before its effect starts the next request.
  if (isLoading || (!loadFailed && productData && productData.id !== activeProductId)) {
    return (
      <div className={styles.page}>
        <div className={styles.productGrid} aria-busy="true" aria-label={english ? 'Loading product' : 'جاري تحميل المنتج'}>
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
          title={english ? 'Unable to load product' : 'تعذّر تحميل المنتج'}
          description={english ? 'Please try again in a moment.' : 'حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل'}
          actionLabel={english ? 'Retry' : 'إعادة المحاولة'}
          onAction={reloadDetails}
        />
      </div>
    );
  }

  const favoriteLabel = english
    ? (wishlist.saved ? 'In wishlist' : 'Add to wishlist')
    : (wishlist.saved ? 'في المفضلة' : 'أضف للمفضلة');
  const categoryName = categoryLabel({ name: productData.category, englishName: productData.categoryEnglish }, english);
  const breadcrumbItems = [
    { label: english ? 'Home' : 'الرئيسية', pageId: 'home' },
    { label: english ? 'Shop' : 'المتجر', pageId: 'shop' },
    {
      label: categoryName,
      isolate: true,
      pageId: 'category',
      params: productData.categoryId ? { categoryId: productData.categoryId, categoryName } : undefined,
    },
    { label: name, pageId: null, isolate: true },
  ];

  return (
    <div className={`${styles.page} smart-surface`} dir={dir} data-auth-theme={theme}>
      <Breadcrumb items={breadcrumbItems} onNavigate={onNavigate} />

      <div className={styles.productGrid}>
        {/* ── Gallery ── */}
        {productData.images.length ? (
          <ProductGallery key={productData.id} images={productData.images} name={name}
            english={english} theme={theme} />
        ) : (
          <div className={styles.mainImage} role="img" aria-label={english ? 'No product image' : 'لا توجد صورة للمنتج'}>
            <ImageIcon size={80} />
          </div>
        )}

        {!productData.inStock ? (
          <SoldOutDetails english={english} product={productData} name={name} variant={variant}
            rating={<ProductRatingSlot reviews={reviews} />} onNavigate={onNavigate} />
        ) : <ProductDetails
          english={english}
          product={productData}
          name={name}
          quantity={quantity}
          rating={<ProductRatingSlot reviews={reviews} />}
          onNavigate={onNavigate}
          limitRefused={cart.code === 'cart_quantity_limit'}
          quantityError={cart.status === 'shortage'
            ? <StockRefusal productId={productData.id} code={cart.code} english={english} onNavigate={onNavigate} />
            : cart.code === 'cart_quantity_limit'
              ? <CartLimitRefusal count={cart.cartCount} english={english} />
              : cart.message}
          selector={
            <QuantitySelector
              value={productData.inStock ? quantity : 0}
              max={productData.maxQuantity}
              invalid={cart.status === 'invalid' || cart.status === 'shortage'}
              disabled={isAddingToCart || !productData.inStock}
              onChange={(next) => {
                setCart({ status: 'idle' });
                setQuantity(next);
              }}
              english={english}
            />
          }
          cart={
            <Button
              variant="primary"
              icon={<ShoppingCart size={16} />}
              onClick={handleAddToCart}
              disabled={!canAdd}
              aria-busy={isAddingToCart}
            >
              {english ? (isAddingToCart ? 'Adding…' : 'Add to cart') : (isAddingToCart ? 'جاري الإضافة...' : 'أضف للسلة')}
            </Button>
          }
          favorite={
            <Button
              variant="outline"
              className={styles.favorite}
              ariaLabel={favoriteLabel}
              icon={<Heart size={16} fill={wishlist.saved ? 'currentColor' : 'none'} />}
              onClick={() => void wishlist.toggle()}
              disabled={wishlist.loading || wishlist.busy || wishlist.loadFailed}
              aria-busy={wishlist.loading || wishlist.busy}
              aria-pressed={wishlist.saved}
            >
              <span className={styles.favoriteLabel}>{favoriteLabel}</span>
              <span className={styles.shortLabel}>{english ? 'Wishlist' : 'المفضلة'}</span>
            </Button>
          }
          feedback={<>
            {cart.status === 'success' && (
              <p className={styles.statusSuccess} role="status" aria-live="polite">
                {english ? '✓ Added to cart.' : '✓ تم إضافة المنتج للسلة بنجاح'}
              </p>
            )}
            {wishlist.loadFailed && (
              <LoadErrorCard compact title={english ? 'Unable to load wishlist' : 'تعذّر تحميل المفضلة'}
                retryLabel={english ? 'Retry' : 'إعادة المحاولة'} onRetry={wishlist.retry} />
            )}
          </>}
        />}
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
        <section className={styles.related} aria-label={english ? 'Similar products' : 'منتجات مشابهة'}>
          <SectionHeader title={english ? 'Similar products' : 'منتجات مشابهة'} />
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
      {!productData.inStock && <PrototypeSwitcher english={english} variant={variant}
        names={PAGE_VARIANTS[english ? 'en' : 'ar']} onChange={setVariant} />}
    </div>
  );
}

export default ProductPage;
