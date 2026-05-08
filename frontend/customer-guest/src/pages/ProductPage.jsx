import { useState, useEffect } from 'react';
import { ImageIcon, Heart, ShoppingCart, Check, Star } from 'lucide-react';
import { useApi } from '../context/ApiContext.jsx';
import { Breadcrumb } from '../components/Breadcrumb.jsx';
import { Badge } from '../components/Badge.jsx';
import { StarRating } from '../components/StarRating.jsx';
import { QuantitySelector } from '../components/QuantitySelector.jsx';
import { Button } from '../components/Button.jsx';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { InputField } from '../components/InputField.jsx';
import { products } from '../data/index.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ProductPage.module.css';

function toArabicNumerals(input) {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

const reviews = [
  {
    name: 'أحمد الشامي',
    rating: 5,
    text: 'تحفة فنية حقيقية! التفاصيل مذهلة والقطعة أجمل من الصور.',
    date: '٠٢/٠٤/٢٠٢٦',
  },
  {
    name: 'Sarah M.',
    rating: 5,
    text: 'Beautiful craftsmanship. It\'s the centerpiece of our living room now.',
    date: '٢٥/٠٣/٢٠٢٦',
  },
];

export function ProductPage({ onNavigate }) {
  const { baseUrl, buildRequestInit, endpoints, selectedProductId } = useApi();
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

  const isLoggedIn = Boolean(localStorage.getItem('token') || localStorage.getItem('user'));

  useEffect(() => {
    if (!selectedProductId) {
      setError('No product selected');
      setIsLoading(false);
      return;
    }

    const fetchProductDetails = async () => {
      setIsLoading(true);
      setError('');

      try {
        const apiUrl = `${baseUrl}${endpoints.productDetails}`;
        console.log('Fetching product details from:', apiUrl, 'Product ID:', selectedProductId);

        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({ product_id: selectedProductId }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.message || `API Error: ${response.status}`);
        }

        const data = await response.json();
        console.log('Product details received:', data);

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
        setActiveImageIdx(0);
      } catch (err) {
        console.error('Error fetching product details:', err);
        setError(err.message || 'Failed to load product details');
      } finally {
        setIsLoading(false);
      }
    };

    fetchProductDetails();
  }, [selectedProductId, baseUrl, endpoints]);

  const handleAddToCart = async () => {
    if (!selectedProductId) {
      setAddToCartMessage('خطأ: لم يتم تحديد المنتج');
      return;
    }

    setIsAddingToCart(true);
    setAddToCartMessage('');

    try {
      const cartUrl = `${baseUrl}/api/customers/product-carts`;
      const response = await fetch(
        cartUrl,
        buildRequestInit({
          method: 'POST',
          includeAuth: true,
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

      const data = await response.json();
      console.log('Product added to cart:', data);
      setAddToCartMessage('✓ تم إضافة المنتج للسلة بنجاح');

      // Reset quantity after successful add
      setTimeout(() => {
        setQuantity(1);
        setAddToCartMessage('');
      }, 2000);
    } catch (err) {
      console.error('Error adding to cart:', err);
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
      const response = await fetch(
        wishlistUrl,
        buildRequestInit({
          method: 'POST',
          includeAuth: true,
          body: JSON.stringify({
            product_id: selectedProductId,
          }),
        }),
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `خطأ: ${response.status}`);
      }

      const data = await response.json();
      console.log('Product added to wishlist:', data);
      setWishlistMessage('✓ تم إضافة المنتج للمفضلة بنجاح');

      // Clear message after 2 seconds
      setTimeout(() => {
        setWishlistMessage('');
      }, 2000);
    } catch (err) {
      console.error('Error adding to wishlist:', err);
      setWishlistMessage(`خطأ: ${err.message}`);
    } finally {
      setIsAddingToWishlist(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!selectedProductId) {
      setReviewSubmitStatus('error');
      setReviewSubmitMessage('خطأ: لم يتم تحديد المنتج');
      return;
    }

    setIsSubmittingReview(true);
    setReviewSubmitMessage('');
    setReviewSubmitStatus('idle');

    try {
      const url = `${baseUrl}/api/customers/products/${selectedProductId}/reviews`;
      const response = await fetch(
        url,
        buildRequestInit({
          method: 'POST',
          includeAuth: true,
          body: JSON.stringify({ rate: reviewRating, feedback: reviewText.trim() }),
        }),
      );

      if (!response.ok) {
        let backendMessage = '';
        try {
          const errorData = await response.json();
          backendMessage = errorData?.message || '';
        } catch (_parseErr) {
          // ignore JSON parse failures
        }

        let friendlyMessage;
        if (response.status === 404) {
          friendlyMessage = 'هذه الميزة قيد التفعيل، حاول لاحقاً';
        } else if (response.status === 401) {
          friendlyMessage = 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً';
        } else {
          friendlyMessage = backendMessage || 'تعذّر إرسال التقييم، حاول لاحقاً';
        }

        setReviewSubmitStatus('error');
        setReviewSubmitMessage(friendlyMessage);
        return;
      }

      setReviewSubmitStatus('success');
      setReviewSubmitMessage('شكراً لك! سيتم نشر تقييمك بعد المراجعة');
      setReviewRating(0);
      setReviewText('');
      setTimeout(() => setReviewSubmitMessage(''), 4000);
      // TODO: when GET reviews endpoint is available, trigger refetch here.
    } catch (err) {
      console.error('Error submitting review:', err);
      setReviewSubmitStatus('error');
      setReviewSubmitMessage('تعذّر إرسال التقييم، حاول لاحقاً');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-stone)' }}>
        جاري تحميل تفاصيل المنتج...
      </div>
    );
  }

  if (error || !productData) {
    return (
      <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--color-red)' }}>
        {error || 'Failed to load product'}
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
        <div>
          <div className={styles.mainImage}>
            {productData.images.length > 0 ? (
              <img
                src={productData.images[activeImageIdx]}
                alt={productData.name}
                loading="eager"
                decoding="async"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: 'center',
                }}
              />
            ) : (
              <ImageIcon size={80} />
            )}
          </div>
          {productData.images.length > 1 && (
            <div className={styles.thumbnails}>
              {productData.images.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  onClick={() => setActiveImageIdx(i)}
                  aria-label={`صورة ${toArabicNumerals(i + 1)}`}
                  className={i === activeImageIdx ? styles.thumbActive : styles.thumb}
                >
                  <img
                    src={src}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'center',
                    }}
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
            <StarRating rating={productData.rating} reviewCount={48} size="md" />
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
            <p style={{
              marginTop: 'var(--space-3)',
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              backgroundColor: addToCartMessage.includes('خطأ') ? '#fee' : '#f0fdf4',
              color: addToCartMessage.includes('خطأ') ? 'var(--color-red)' : 'var(--color-green)',
              fontSize: 'var(--font-size-sm)',
            }}>
              {addToCartMessage}
            </p>
          )}

          {wishlistMessage && (
            <p style={{
              marginTop: 'var(--space-3)',
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              backgroundColor: wishlistMessage.includes('خطأ') ? '#fee' : '#f0fdf4',
              color: wishlistMessage.includes('خطأ') ? 'var(--color-red)' : 'var(--color-green)',
              fontSize: 'var(--font-size-sm)',
            }}>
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
      {/* TODO: refetch when GET reviews endpoint wired */}
      <div className={styles.reviews}>
        <SectionHeader title="تقييمات العملاء" align="start" />
        {reviews.map((r) => (
          <div key={r.name} className={styles.reviewCard}>
            <div className={styles.reviewHeader}>
              <div>
                <p className={styles.reviewName}>{r.name}</p>
                <StarRating rating={r.rating} size="sm" />
              </div>
              <span className={styles.reviewDate}>{r.date}</span>
            </div>
            <p className={styles.reviewText}>{r.text}</p>
          </div>
        ))}
      </div>

      {/* ── Related Products ── */}
      <div className={styles.related}>
        <SectionHeader title="منتجات مشابهة" />
        <div className={styles.relatedGrid}>
          {products.slice(1, 5).map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onNavigate={() => onNavigate?.('product')}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export default ProductPage;
