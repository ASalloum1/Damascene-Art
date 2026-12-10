import { customerFetch } from '../api/customerAuth.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { ImageIcon, Heart, ShoppingCart, Check, Star, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { Breadcrumb } from '../components/Breadcrumb.jsx';
import { Badge } from '../components/Badge.jsx';
import { StarRating } from '../components/StarRating.jsx';
import { QuantitySelector } from '../components/QuantitySelector.jsx';
import { Button } from '../components/Button.jsx';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { InputField } from '../components/InputField.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { fetchProductReviews, fetchSimilarProducts } from '../api/catalogApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import styles from './ProductPage.module.css';

function toArabicNumerals(input) {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

/** dd/mm/yyyy in Arabic-Indic digits, the date format the review cards use. */
function formatReviewDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const pad = (value) => String(value).padStart(2, '0');
  return toArabicNumerals(`${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`);
}

const REVIEW_ERRORS = {
  401: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً',
  403: 'يمكنك تقييم المنتج بعد استلام طلب يحتويه',
  404: 'هذا المنتج لم يعد متاحاً للتقييم',
  422: 'تحقّق من التقييم والنص ثم أعد المحاولة',
  429: 'محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة',
};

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
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewHoverRating, setReviewHoverRating] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewSubmitMessage, setReviewSubmitMessage] = useState('');
  const [reviewSubmitStatus, setReviewSubmitStatus] = useState('idle'); // 'idle' | 'success' | 'error'
  // Keyed by product so a list for the previous product never shows on the next one.
  const [similar, setSimilar] = useState({ productId: null, products: [] });
  const similarProducts = similar.productId === activeProductId ? similar.products : [];
  // The last finished reviews request, keyed like the similar products:
  // { productId, key, status: 'ready' | 'error', summary, reviews }.
  const [reviewsLoad, setReviewsLoad] = useState({ productId: null, key: null, status: 'loading', summary: null, reviews: [] });
  const [reviewsKey, setReviewsKey] = useState(0);
  const reviewsCurrent = reviewsLoad.productId === activeProductId && reviewsLoad.key === reviewsKey;
  const reviewsStatus = reviewsCurrent ? reviewsLoad.status : 'loading';
  const reviewSummary = reviewsCurrent ? reviewsLoad.summary : null;
  const productReviews = reviewsCurrent ? reviewsLoad.reviews : [];
  const thumbnailsRef = useRef(null);

  const isLoggedIn = Boolean(session.user);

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

  const handleSubmitReview = async () => {
    if (!activeProductId) {
      setReviewSubmitStatus('error');
      setReviewSubmitMessage('خطأ: لم يتم تحديد المنتج');
      return;
    }

    setIsSubmittingReview(true);
    setReviewSubmitMessage('');
    setReviewSubmitStatus('idle');

    try {
      const url = `${baseUrl}/api/customers/products/${activeProductId}/reviews`;
      const response = await customerFetch(
        url,
        buildRequestInit({
          method: 'POST',

          body: JSON.stringify({ rating: reviewRating, text: reviewText.trim() }),
        }),
      );

      if (!response.ok) {
        let backendMessage = '';
        try {
          const errorData = await response.json();
          backendMessage = errorData?.message || '';
        } catch {
          // ignore JSON parse failures
        }

        if (!REVIEW_ERRORS[response.status]) {
          console.error('ProductPage: review submit failed', { productId: activeProductId, status: response.status, message: backendMessage });
        }
        setReviewSubmitStatus('error');
        setReviewSubmitMessage(REVIEW_ERRORS[response.status] || 'تعذّر إرسال التقييم، حاول لاحقاً');
        return;
      }

      // 201 is a first review; 200 edits the customer's one review, which goes back to moderation.
      setReviewSubmitStatus('success');
      setReviewSubmitMessage(
        response.status === 201
          ? 'شكراً لك! سيتم نشر تقييمك بعد المراجعة'
          : 'تم تحديث تقييمك، وسيظهر بعد المراجعة',
      );
      setReviewRating(0);
      setReviewText('');
      setTimeout(() => setReviewSubmitMessage(''), 4000);
      reloadReviews();
    } catch {
      setReviewSubmitStatus('error');
      setReviewSubmitMessage('تعذّر إرسال التقييم، حاول لاحقاً');
    } finally {
      setIsSubmittingReview(false);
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
            {/* The same average and count as the reviews below (ADR 0031). */}
            {reviewsStatus === 'ready' ? (
              <StarRating rating={reviewSummary?.average ?? 0} reviewCount={reviewSummary?.count ?? 0} size="md" />
            ) : reviewsStatus === 'loading' ? (
              <Skeleton variant="row" width="140px" height="20px" />
            ) : null}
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

      {/* ── Add Review ── */}
      <section className={styles.addReview} aria-labelledby="add-review-heading">
        <SectionHeader title="أضف تقييمك" align="start" />

        {!isLoggedIn ? (
          <div className={styles.loginPrompt}>
            <p>سجّل دخول لتترك تقييمك</p>
            <Button variant="outline" onClick={() => onNavigate?.('login')}>
              تسجيل الدخول
            </Button>
          </div>
        ) : (
          <form
            className={styles.reviewForm}
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitReview();
            }}
          >
            <div className={styles.ratingRow}>
              <span className={styles.ratingLabel}>تقييمك:</span>
              <div
                className={styles.starInput}
                role="radiogroup"
                aria-label="اختر التقييم بالنجوم"
                onMouseLeave={() => setReviewHoverRating(0)}
              >
                {[1, 2, 3, 4, 5].map((n) => {
                  const filled = (reviewHoverRating || reviewRating) >= n;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={reviewRating === n}
                      aria-label={`${toArabicNumerals(n)} من ٥ نجوم`}
                      className={styles.starBtn}
                      onClick={() => setReviewRating(n)}
                      onMouseEnter={() => setReviewHoverRating(n)}
                      onFocus={() => setReviewHoverRating(n)}
                      onBlur={() => setReviewHoverRating(0)}
                      disabled={isSubmittingReview}
                    >
                      <Star
                        size={28}
                        fill={filled ? 'var(--color-gold)' : 'none'}
                        stroke={filled ? 'var(--color-gold)' : 'var(--color-stone-light)'}
                        strokeWidth={1.5}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <InputField
              textarea
              rows={4}
              label="ملاحظاتك"
              placeholder="شاركنا انطباعك عن المنتج..."
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value.slice(0, 500))}
              disabled={isSubmittingReview}
            />
            <div className={styles.charCounter}>
              {toArabicNumerals(reviewText.length)} / {toArabicNumerals(500)}
            </div>

            <div className={styles.submitRow}>
              <Button
                type="submit"
                variant="primary"
                disabled={
                  reviewRating === 0 ||
                  reviewText.trim().length < 10 ||
                  reviewText.length > 500 ||
                  isSubmittingReview
                }
              >
                {isSubmittingReview ? 'جاري الإرسال...' : 'إرسال التقييم'}
              </Button>
            </div>

            {reviewSubmitMessage && (
              <p
                className={
                  reviewSubmitStatus === 'success'
                    ? styles.statusSuccess
                    : styles.statusError
                }
                role="status"
                aria-live="polite"
              >
                {reviewSubmitMessage}
              </p>
            )}
          </form>
        )}
      </section>

      {/* ── Reviews ── */}
      {/* Published reviews, and those nobody hid within 7 days (GET products/{id}/reviews). */}
      <section className={styles.reviews} aria-label="تقييمات العملاء" aria-busy={reviewsStatus === 'loading'}>
        <SectionHeader title="تقييمات العملاء" align="start" />
        {reviewsStatus === 'loading' ? (
          <div className={styles.skeletonStack}>
            <Skeleton variant="card" height="96px" count={2} />
          </div>
        ) : reviewsStatus === 'error' ? (
          <EmptyState
            title="تعذّر تحميل التقييمات"
            actionLabel="إعادة المحاولة"
            onAction={reloadReviews}
          />
        ) : productReviews.length === 0 ? (
          <EmptyState title="لا توجد تقييمات لهذا المنتج بعد" />
        ) : (
          productReviews.map((review, index) => (
            <article key={`${review.submittedAt}-${index}`} className={styles.reviewCard}>
              <div className={styles.reviewHeader}>
                <div>
                  <p className={styles.reviewName}>{review.author ?? 'زبون'}</p>
                  <StarRating rating={review.rating} size="sm" />
                </div>
                <span className={styles.reviewDate}>{formatReviewDate(review.submittedAt)}</span>
              </div>
              {review.text ? <p className={styles.reviewText}>{review.text}</p> : null}
            </article>
          ))
        )}
      </section>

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
