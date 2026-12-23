import { useEffect, useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { ProductCard, ProductCardSkeleton } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { StoreSurface } from '../components/StoreSurface.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { formatCount, searchProducts } from '../api/catalogApi.js';
import { buildStorefrontUrl } from '../router/storefrontRoutes.js';
import styles from './SearchPage.module.css';

const COPY = {
  ar: {
    title: 'البحث في المتجر',
    placeholder: 'ابحث باسم المنتج أو التصنيف',
    label: 'ابحث عن منتج',
    submit: 'بحث',
    results: (n) => `${n === 1 ? 'نتيجة واحدة' : n === 2 ? 'نتيجتان' : `${formatCount(n)} ${n <= 10 ? 'نتائج' : 'نتيجة'}`} للبحث عن`,
    resultsTitle: 'نتائج البحث',
    hint: 'اكتب اسم منتج أو تصنيف ثم اضغط بحث',
    searching: 'جارٍ البحث',
    errorTitle: 'تعذّر البحث الآن',
    errorText: 'حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل',
    emptyTitle: 'لا توجد نتائج',
    emptyText: (query) => <>لا توجد منتجات تطابق «<bdi>{query}</bdi>»، جرّب كلمة أخرى أو تصفّح المتجر</>,
    browse: 'تصفّح المتجر',
    quote: ['«', '»'],
  },
  en: {
    title: 'Search the store',
    placeholder: 'Search by product or category name',
    label: 'Search for a product',
    submit: 'Search',
    results: (n) => `${formatCount(n)} ${n === 1 ? 'result' : 'results'} for`,
    resultsTitle: 'Search results',
    hint: 'Type a product or category name, then select Search',
    searching: 'Searching',
    errorTitle: 'Search is unavailable right now',
    errorText: 'We could not reach the store. Please try again in a moment.',
    emptyTitle: 'No results',
    emptyText: (query) => <>No products match “<bdi>{query}</bdi>”. Try another word or browse the shop.</>,
    browse: 'Browse the shop',
    quote: ['“', '”'],
  },
};

/**
 * Searches GET /api/customers/search?q=, which matches product and category
 * names. Opened with params.query, it searches for it right away.
 */
export function SearchPage({ onNavigate, onReplaceUrl, params }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const t = COPY[useAuthPreferences().preferences.language === 'en' ? 'en' : 'ar'];
  const routeQuery = (params?.query ?? '').trim();
  const [inputValue, setInputValue] = useState(routeQuery);
  const [prevRouteQuery, setPrevRouteQuery] = useState(routeQuery);
  // `attempt` makes a repeated search for the same words run again.
  const [submitted, setSubmitted] = useState({ query: routeQuery, attempt: 0 });
  // The last finished search: { key: submitted, status: 'ready' | 'error', results }.
  const [loaded, setLoaded] = useState({ key: null, results: [] });

  if (routeQuery !== prevRouteQuery) {
    setPrevRouteQuery(routeQuery);
    setInputValue(routeQuery);
    if (routeQuery !== submitted.query) {
      setSubmitted((prev) => ({ query: routeQuery, attempt: prev.attempt + 1 }));
    }
  }

  useEffect(() => {
    if (!submitted.query) return undefined;
    const controller = new AbortController();
    searchProducts(baseUrl, { q: submitted.query }, controller.signal)
      .then((results) => setLoaded({ key: submitted, status: 'ready', results }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('SearchPage: search request failed', { query: submitted.query, err });
        setLoaded({ key: submitted, status: 'error', results: [] });
      });
    return () => controller.abort();
  }, [baseUrl, submitted]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextQuery = inputValue.trim();
    onReplaceUrl?.(buildStorefrontUrl('search', { query: nextQuery }));
    setSubmitted((prev) => ({ query: nextQuery, attempt: prev.attempt + 1 }));
  };

  const openProduct = (productId) => {
    setSelectedProductId(productId);
    onNavigate?.('product', { productId });
  };

  const query = submitted.query;
  let status = 'idle';
  if (query) status = loaded.key === submitted ? loaded.status : 'loading';
  const results = loaded.key === submitted ? loaded.results : [];

  return (
    <StoreSurface>
      <div className={styles.container}>
        {/* Search Hero */}
        <div className={styles.hero}>
          <h1 className={styles.heroTitle}>
            <Search size={24} className={styles.heroIcon} aria-hidden="true" />
            {t.title}
          </h1>
          <form className={styles.searchRow} onSubmit={handleSubmit} role="search">
            <input
              type="search"
              className={styles.searchInput}
              placeholder={t.placeholder}
              dir="auto"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              aria-label={t.label}
            />
            <Button variant="primary" type="submit">{t.submit}</Button>
          </form>
        </div>

        {/* The heading level between the page's title and the product names. */}
        {status === 'idle' ? null : <h2 className="visually-hidden">{t.resultsTitle}</h2>}

        {status === 'ready' && results.length > 0 ? (
          <p className={styles.resultsMeta} aria-live="polite">
            {t.results(results.length)}{' '}
            <span className={styles.resultsKeyword}>{t.quote[0]}<bdi>{query}</bdi>{t.quote[1]}</span>
          </p>
        ) : null}

        {status === 'idle' ? (
          <p className={styles.hint}>{t.hint}</p>
        ) : status === 'loading' ? (
          <div className={styles.grid} aria-busy="true" aria-label={t.searching}>
            {Array.from({ length: 8 }, (_, index) => <ProductCardSkeleton key={index} />)}
          </div>
        ) : status === 'error' ? (
          <LoadErrorCard
            title={t.errorTitle}
            description={t.errorText}
            onRetry={() => setSubmitted((prev) => ({ ...prev, attempt: prev.attempt + 1 }))}
          />
        ) : results.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={t.emptyTitle}
            description={t.emptyText(query)}
            actionLabel={t.browse}
            onAction={() => onNavigate?.('shop')}
          />
        ) : (
          <div className={styles.grid}>
            {results.map((product) => (
              <ProductCard key={product.id} product={product} onNavigate={() => openProduct(product.id)} />
            ))}
          </div>
        )}
      </div>
    </StoreSurface>
  );
}

export default SearchPage;
