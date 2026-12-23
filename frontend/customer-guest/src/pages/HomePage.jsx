import { useCallback, useEffect, useState } from 'react';
import { Layers, Diamond, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Button } from '../components/Button.jsx';
import { ProductCard, ProductCardSkeleton } from '../components/ProductCard.jsx';
import { CategoryCard, CategoryCardSkeleton } from '../components/CategoryCard.jsx';
import { TestimonialCard } from '../components/TestimonialCard.jsx';
import '../components/reviews/reviewsTheme.css';
import { Ornament } from '../components/Ornament.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { StoreSurface } from '../components/StoreSurface.jsx';
import { categoryLabel, fetchCategories, fetchStoreHighlights, searchProducts } from '../api/catalogApi.js';
import { homeCopy } from './homeCopy.js';
import styles from './HomePage.module.css';

const FEATURED_COUNT = 4;
const CATEGORY_PLACEHOLDERS = 3; // one row of the grid
const EMPTY_PRODUCTS = [];

export function HomePage({ onNavigate }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = homeCopy[english ? 'en' : 'ar'];
  // The last finished catalog request: { key, status: 'ready' | 'error', categories, products }.
  const [loaded, setLoaded] = useState({ key: null, status: 'loading', categories: [], products: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const current = loaded.key === reloadKey;
  const status = current ? loaded.status : 'loading';
  const categories = current ? loaded.categories : [];
  const products = current ? loaded.products : EMPTY_PRODUCTS;

  // Categories and their visible-product counts from GET categories; the
  // featured pieces from GET search with no filters, which lists every product.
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
  useEffect(() => {
    const controller = new AbortController();
    fetchStoreHighlights(baseUrl, controller.signal)
      .then((reviews) => {
        if (!controller.signal.aborted) setTestimonials(reviews);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setTestimonials([]);
        console.error('HomePage: store ratings request failed', { status: err?.status });
      });
    return () => controller.abort();
  }, [baseUrl]);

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
      <span>{t.loadError}</span>
      <Button variant="outline" size="sm" onClick={retry}>
        {t.retry}
      </Button>
    </div>
  );

  return (
    <StoreSurface>
      {/* ── 1. Hero ── */}
      <section className={styles.hero}>
        <Ornament />
        <div className={styles.heroContent}>
          <div className={styles.heroOrnament}>
            <Diamond size={10} />
            <Diamond size={10} />
            <Diamond size={10} />
          </div>
          <p className={styles.heroTagline}>{t.tagline}</p>
          <h1 className={styles.heroTitle}>
            {t.title}
          </h1>
          <p className={styles.heroSubtitle}>
            {t.subtitle}
          </p>
          <div className={styles.heroBtns}>
            <Button variant="primary" onClick={() => onNavigate?.('shop')}>
              {t.explore}
            </Button>
            <Button variant="outline" onClick={() => onNavigate?.('about')}>
              {t.journey}
            </Button>
          </div>
        </div>
      </section>

      {/* ── 2. Categories ── */}
      <section className={styles.categories}>
        <div className={styles.container}>
          <SectionHeader
            title={t.categoriesTitle}
            subtitle={t.categoriesSubtitle}
          />
          {status === 'error' ? loadError : (
            <div
              className={styles.categoryGrid}
              aria-busy={status === 'loading' ? 'true' : undefined}
            >
              {status === 'loading' ? (
                Array.from({ length: CATEGORY_PLACEHOLDERS }, (_, index) => <CategoryCardSkeleton key={index} withCount />)
              ) : categories.length === 0 ? (
                <p className={styles.emptyNote}>{t.noCategories}</p>
              ) : (
                categories.map((cat) => (
                  <CategoryCard
                    key={cat.id}
                    id={cat.id}
                    name={categoryLabel(cat, english)}
                    count={cat.productCount}
                    icon={Layers}
                    onNavigate={onNavigate}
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
            title={t.featuredTitle}
            subtitle={t.featuredSubtitle}
          />
          {status === 'error' ? loadError : (
            <div
              className={styles.productGrid}
              aria-busy={status === 'loading' ? 'true' : undefined}
            >
              {status === 'loading' ? (
                Array.from({ length: FEATURED_COUNT }, (_, index) => <ProductCardSkeleton key={index} />)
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
              {t.viewAll}
            </Button>
          </div>
        </div>
      </section>

      {/* ── 4. Story ── */}
      <section className={styles.story}>
        <Ornament />
        <div className={styles.storyContent}>
          <SectionHeader
            title={t.storyTitle}
            subtitle={t.storySubtitle}
            light
          />
          <p className={styles.storyText}>
            {t.story}
          </p>
          <Button variant="primary" onClick={() => onNavigate?.('about')}>
            {t.heritage}
          </Button>
        </div>
      </section>

      {/* ── 5. Testimonials ── */}
      {testimonials.length > 0 ? (
        <section
          className={`reviews-surface ${styles.testimonials}`}
          data-auth-theme={preferences.theme}
          aria-label={t.testimonials}
        >
          <div className={styles.container}>
            <SectionHeader title={t.testimonials} />
            <div className={styles.testimonialGrid}>
              {testimonials.map((testimonial, index) => (
                <TestimonialCard
                  key={`${testimonial.submitted_at}-${index}`}
                  name={testimonial.author ?? t.customer}
                  text={testimonial.text}
                  rating={testimonial.rating}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </StoreSurface>
  );
}

export default HomePage;
