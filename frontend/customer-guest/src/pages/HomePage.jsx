import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Layers, Diamond, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Button } from '../components/Button.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { CategoryCard } from '../components/CategoryCard.jsx';
import { TestimonialCard } from '../components/TestimonialCard.jsx';
import { Ornament } from '../components/Ornament.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { fetchCategories, fetchStoreHighlights, formatCount, searchProducts } from '../api/catalogApi.js';
import { PrototypeSwitcher } from '../prototype/PrototypeSwitcher.jsx';
import { usePrototypeState, usePrototypeVariant } from '../prototype/prototypeParams.js';
import styles from './HomePage.module.css';

// PROTOTYPE ONLY (#251): ?variant=A|B|C picks the «آراء زبائننا» design; A is the current grid.
const ReviewsB = lazy(() => import('./prototype-251/reviews/ReviewsB.jsx'));
const ReviewsC = lazy(() => import('./prototype-251/reviews/ReviewsC.jsx'));
const REVIEW_VARIANTS = [
  { key: 'A', name: { ar: 'الشبكة الحالية', en: 'Current grid' } },
  { key: 'B', name: { ar: 'رأي بارز وقائمة', en: 'Lead quote and list' } },
  { key: 'C', name: { ar: 'شريط برأي واحد', en: 'One-at-a-time band' } },
];
const REVIEW_VARIANT_KEYS = REVIEW_VARIANTS.map((variant) => variant.key);

const FEATURED_COUNT = 4;
const EMPTY_PRODUCTS = [];

export function HomePage({ onNavigate }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const testimonialsTitle = english ? 'What our customers say' : 'آراء زبائننا';
  // The last finished catalog request: { key, status: 'ready' | 'error', categories, products }.
  const [loaded, setLoaded] = useState({ key: null, status: 'loading', categories: [], products: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const current = loaded.key === reloadKey;
  const status = current ? loaded.status : 'loading';
  const categories = current ? loaded.categories : [];
  const products = current ? loaded.products : EMPTY_PRODUCTS;

  const productCountsByCategory = useMemo(() => {
    const counts = new Map();
    products.forEach((product) => {
      counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
    });
    return counts;
  }, [products]);

  // Categories from GET categories; their counts and the featured pieces from
  // GET search with no filters, which lists every product.
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchCategories(baseUrl, controller.signal),
      searchProducts(baseUrl, {}, controller.signal),
    ])
      .then(([nextCategories, nextProducts]) => {
        setLoaded({ key: reloadKey, status: 'ready', categories: nextCategories, products: nextProducts });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('HomePage: catalog request failed', err);
        setLoaded({ key: reloadKey, status: 'error', categories: [], products: [] });
      });
    return () => controller.abort();
  }, [baseUrl, reloadKey]);

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  // Published store ratings with text (ADR 0031). The section is extra
  // reassurance, so it stays hidden until there is something real to show.
  const [testimonials, setTestimonials] = useState([]);
  // PROTOTYPE ONLY (#251): B and C also show a loading state.
  const [testimonialsStatus, setTestimonialsStatus] = useState('loading');
  useEffect(() => {
    const controller = new AbortController();
    fetchStoreHighlights(baseUrl, controller.signal)
      .then((reviews) => {
        setTestimonials(reviews);
        setTestimonialsStatus('ready');
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('HomePage: store ratings request failed', { status: err?.status });
        setTestimonialsStatus('error');
      });
    return () => controller.abort();
  }, [baseUrl]);
  const reviewsVariant = usePrototypeVariant('home-reviews', REVIEW_VARIANT_KEYS);
  const forcedReviewsState = usePrototypeState();
  const shownReviewsStatus = forcedReviewsState ?? testimonialsStatus;
  const shownReviews = forcedReviewsState ? [] : testimonials;

  const countFor = (categoryId) => formatCount(productCountsByCategory.get(categoryId) ?? 0);

  const featured = [...products]
    .sort((a, b) => b.rating - a.rating)
    .slice(0, FEATURED_COUNT);

  const openProduct = (productId) => {
    setSelectedProductId(productId);
    onNavigate?.('product', { productId });
  };

  const loadError = (
    <div className={styles.loadError} role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <span>تعذّر تحميل المجموعة الآن</span>
      <Button variant="outline" size="sm" onClick={retry}>
        إعادة المحاولة
      </Button>
    </div>
  );

  return (
    <div>
      {/* ── 1. Hero ── */}
      <section className={styles.hero}>
        <Ornament />
        <div className={styles.heroContent}>
          <div className={styles.heroOrnament}>
            <Diamond size={10} />
            <Diamond size={10} />
            <Diamond size={10} />
          </div>
          <p className={styles.heroTagline}>✦ أناقة التاريخ تتجلى في منزلك ✦</p>
          <h1 className={styles.heroTitle}>
            روائع دمشقية تروي حكايا الإبداع بأنامل كبار الحرفيين
          </h1>
          <p className={styles.heroSubtitle}>
            انغمس في سحر الموزاييك والبروكار والزجاج المنفوخ والخشب المطعّم بعرق اللؤلؤ
          </p>
          <div className={styles.heroBtns}>
            <Button variant="primary" onClick={() => onNavigate?.('shop')}>
              استكشف المجموعة
            </Button>
            <Button variant="outline" onClick={() => onNavigate?.('about')}>
              رحلتنا مع الأصالة
            </Button>
          </div>
        </div>
      </section>

      {/* ── 2. Categories ── */}
      <section className={styles.categories}>
        <div className={styles.container}>
          <SectionHeader
            title="روافد الإبداع الشامي"
            subtitle="تجوّل بين روائع الفنون التي تأسر الحواس"
          />
          {status === 'error' ? loadError : (
            <div
              className={styles.categoryGrid}
              aria-busy={status === 'loading' ? 'true' : undefined}
            >
              {status === 'loading' ? (
                <Skeleton variant="card" count={3} />
              ) : categories.length === 0 ? (
                <p className={styles.emptyNote}>لا توجد تصنيفات بعد</p>
              ) : (
                categories.map((cat) => (
                  <CategoryCard
                    key={cat.id}
                    name={cat.name}
                    count={countFor(cat.id)}
                    icon={Layers}
                    onClick={() =>
                      onNavigate?.('category', { categoryId: cat.id, categoryName: cat.name })
                    }
                  />
                ))
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── 3. Featured Products ── */}
      <section className={styles.featured}>
        <div className={styles.container}>
          <SectionHeader
            title="مقتنيات مختارة"
            subtitle="جواهر فنية نُسجت بعناية لتليق بذوقكم الرفيع"
          />
          {status === 'error' ? loadError : (
            <div
              className={styles.productGrid}
              aria-busy={status === 'loading' ? 'true' : undefined}
            >
              {status === 'loading' ? (
                <Skeleton variant="card" count={FEATURED_COUNT} />
              ) : (
                featured.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onNavigate={() => openProduct(product.id)}
                  />
                ))
              )}
            </div>
          )}
          <div className={styles.featuredCta}>
            <Button variant="outline" onClick={() => onNavigate?.('shop')}>
              مشاهدة المجموعة الكاملة ←
            </Button>
          </div>
        </div>
      </section>

      {/* ── 4. Story ── */}
      <section className={styles.story}>
        <Ornament />
        <div className={styles.storyContent}>
          <SectionHeader
            title="سيمفونية الإبداع الدمشقي"
            subtitle="حكايات خُلّدت عبر آلاف السنين من الفن والأصالة"
            light
          />
          <p className={styles.storyText}>
            منذ فجر التاريخ، أبدعت أيدي الحرفيين في دمشق أجمل الفنون التي حاكت الشمس ببريقها. من الموزاييك الذي يزيّن قصور الشرق إلى البروكار الذي كان خياراً للملوك، نحمل هذا الإرث العريق ليكون جزءاً من تفاصيل يومكم.
          </p>
          <Button variant="primary" onClick={() => onNavigate?.('about')}>
            اكتشف المزيد عن إرثنا
          </Button>
        </div>
      </section>

      {/* ── 5. Testimonials ── */}
      {reviewsVariant === 'B' || reviewsVariant === 'C' ? (
        <Suspense fallback={null}>
          {reviewsVariant === 'B'
            ? <ReviewsB status={shownReviewsStatus} reviews={shownReviews} />
            : <ReviewsC status={shownReviewsStatus} reviews={shownReviews} />}
        </Suspense>
      ) : testimonials.length > 0 ? (
        <section className={styles.testimonials} aria-label={testimonialsTitle}>
          <div className={styles.container}>
            <SectionHeader title={testimonialsTitle} />
            <div className={styles.testimonialGrid}>
              {testimonials.map((testimonial, index) => (
                <TestimonialCard
                  key={`${testimonial.submitted_at}-${index}`}
                  name={testimonial.author ?? (english ? 'Customer' : 'زبون')}
                  text={testimonial.text}
                  rating={testimonial.rating}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}
      <PrototypeSwitcher screen="home-reviews" variants={REVIEW_VARIANTS} current={reviewsVariant} states />
    </div>
  );
}

export default HomePage;
