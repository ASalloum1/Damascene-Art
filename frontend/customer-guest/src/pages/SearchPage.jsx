import { useEffect, useState } from 'react';
import { Search, SearchX, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { formatCount, searchProducts } from '../api/catalogApi.js';
import { buildStorefrontUrl } from '../router/storefrontRoutes.js';
import styles from './SearchPage.module.css';

/**
 * Searches GET /api/customers/search?q=, which matches product, category and
 * store names. Opened with params.query, it searches for it right away.
 */
export function SearchPage({ onNavigate, onReplaceUrl, params }) {
  const { baseUrl, setSelectedProductId } = useApi();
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
    <div className={styles.container}>
      {/* Search Hero */}
      <div className={styles.hero}>
        <h1 className={styles.heroTitle}>
          <Search size={24} className={styles.heroIcon} aria-hidden="true" />
          البحث في المتجر
        </h1>
        <form className={styles.searchRow} onSubmit={handleSubmit} role="search">
          <input
            type="search"
            className={styles.searchInput}
            placeholder="ابحث باسم المنتج أو التصنيف أو المتجر"
            dir="auto"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            aria-label="ابحث عن منتج"
          />
          <Button variant="primary" type="submit">بحث</Button>
        </form>
      </div>

      {status === 'ready' && results.length > 0 ? (
        <p className={styles.resultsMeta} aria-live="polite">
          {formatCount(results.length)} {results.length === 1 ? 'نتيجة' : 'نتائج'} للبحث عن{' '}
          <span className={styles.resultsKeyword} dir="auto">«{query}»</span>
        </p>
      ) : null}

      {status === 'idle' ? (
        <p className={styles.hint}>اكتب اسم منتج أو تصنيف أو متجر ثم اضغط بحث</p>
      ) : status === 'loading' ? (
        <div className={styles.grid} aria-busy="true" aria-label="جاري البحث">
          <Skeleton variant="card" count={6} />
        </div>
      ) : status === 'error' ? (
        <EmptyState
          icon={AlertCircle}
          title="تعذّر البحث الآن"
          description="حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل"
          actionLabel="إعادة المحاولة"
          onAction={() => setSubmitted((prev) => ({ ...prev, attempt: prev.attempt + 1 }))}
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="لا توجد نتائج"
          description={<>لا توجد منتجات تطابق «<bdi>{query}</bdi>»، جرّب كلمة أخرى أو تصفّح المتجر</>}
          actionLabel="تصفّح المتجر"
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
  );
}

export default SearchPage;
