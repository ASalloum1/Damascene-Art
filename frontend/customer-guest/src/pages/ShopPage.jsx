// The open list (A) and two reset actions in the compact picker (B, C).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, X, ShoppingBag, AlertCircle, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { fetchCategories, formatCount, searchProducts } from '../api/catalogApi.js';
import {
  DEFAULT_SHOP_FILTERS,
  parseShopQuery,
  serializeShopQuery,
} from '../router/storefrontRoutes.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ShopPrototypeSwitcher from './ShopPrototypeSwitcher.jsx';
import { ShopFilters } from './ShopFiltersPrototype.jsx';
import '../styles/smartSurface.css';
import styles from './ShopPage.module.css';

const LAYOUTS = {
  ar: { A: 'قائمة مفتوحة', B: 'زر مستطيل', C: 'زر بعرض اللوحة' },
  en: { A: 'Open list', B: 'Compact reset', C: 'Full-width reset' },
};
const PAGE_SIZE = 9;
const EMPTY_PRODUCTS = [];

const SORTS = [
  { value: 'newest', label: 'الأحدث', compare: (a, b) => b.createdAt - a.createdAt || b.id - a.id },
  { value: 'price-asc', label: 'السعر: من الأقل إلى الأعلى', compare: (a, b) => a.price - b.price || a.id - b.id },
  { value: 'price-desc', label: 'السعر: من الأعلى إلى الأقل', compare: (a, b) => b.price - a.price || a.id - b.id },
  { value: 'rating', label: 'الأعلى تقييمًا', compare: (a, b) => b.rating - a.rating || a.id - b.id },
];

const EN_SORT = { newest: 'Newest', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low', rating: 'Top rated' };

function parsePrice(value) {
  if (value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function ShopPage({ onNavigate, onReplaceUrl, routeQuery }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const variant = Object.hasOwn(LAYOUTS.ar, routeQuery?.variant) ? routeQuery.variant : 'A';
  const sheet = useRef(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const resultsTop = useRef(null);
  const { filters, page } = useMemo(
    () => parseShopQuery({ ...routeQuery, store: undefined, in_stock: undefined }),
    [routeQuery],
  );
  const [resetKey, setResetKey] = useState(0);
  const [categories, setCategories] = useState([]);
  // The last finished products request: { key, status: 'ready' | 'error', products }.
  const [loaded, setLoaded] = useState({ key: null, status: 'loading', products: [] });
  const [reloadKey, setReloadKey] = useState(0);

  const { categoryId } = filters;
  const requestKey = `${categoryId}|${reloadKey}`;
  const status = loaded.key === requestKey ? loaded.status : 'loading';
  const products = loaded.key === requestKey ? loaded.products : EMPTY_PRODUCTS;

  // Categories for the filter list; the shop still works without them.
  useEffect(() => {
    const controller = new AbortController();
    fetchCategories(baseUrl, controller.signal)
      .then(setCategories)
      .catch((err) => {
        if (!controller.signal.aborted) console.error('ShopPage: categories request failed', err);
      });
    return () => controller.abort();
  }, [baseUrl]);

  // Customers browse a single online assortment (ADR 0041).
  useEffect(() => {
    const controller = new AbortController();
    searchProducts(baseUrl, { categoryId }, controller.signal)
      .then((nextProducts) => {
        setLoaded({ key: requestKey, status: 'ready', products: nextProducts });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('ShopPage: products request failed', { categoryId, err });
        setLoaded({ key: requestKey, status: 'error', products: [] });
      });
    return () => controller.abort();
  }, [baseUrl, categoryId, requestKey]);

  const commitShopState = useCallback((nextFilters, nextPage, layout = variant) => {
    const search = new URLSearchParams(serializeShopQuery(nextFilters, nextPage));
    search.set('variant', layout);
    onReplaceUrl?.(`/shop?${search}`);
  }, [onReplaceUrl, variant]);

  useEffect(() => {
    if (routeQuery?.store != null || routeQuery?.store_id != null || routeQuery?.in_stock != null) {
      commitShopState(filters, page);
    }
  }, [routeQuery, commitShopState, filters, page]);

  const updateFilters = useCallback((patch) => {
    commitShopState({ ...filters, ...patch }, 1);
  }, [commitShopState, filters]);

  const setPage = useCallback((nextPage) => {
    commitShopState(filters, nextPage);
    resultsTop.current?.scrollIntoView({ block: 'start' });
  }, [commitShopState, filters]);

  const resetFilters = () => {
    setResetKey((value) => value + 1);
    commitShopState({ ...DEFAULT_SHOP_FILTERS, sort: filters.sort }, 1);
  };

  const shown = useMemo(() => {
    const min = parsePrice(filters.minPrice);
    const max = parsePrice(filters.maxPrice);
    const sort = SORTS.find((option) => option.value === filters.sort) ?? SORTS[0];
    return products
      .filter((product) =>
        product.inStock
        && (min === null || product.price >= min)
        && (max === null || product.price <= max)
        && product.rating >= filters.minRating)
      .sort(sort.compare);
  }, [products, filters]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = shown.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const hasActiveFilters =
    categoryId !== '' ||
    filters.minPrice !== '' ||
    filters.maxPrice !== '' ||
    filters.minRating !== 0;

  const openProduct = (productId) => {
    setSelectedProductId(productId);
    onNavigate?.('product', { productId });
  };

  const controls = { categories, filters, updateFilters, english, variant };
  const filterTitle = english ? 'Filters' : 'الفلاتر';
  const clearText = english ? 'Clear filters' : 'مسح الفلاتر';
  const Prev = english ? ChevronLeft : ChevronRight;
  const Next = english ? ChevronRight : ChevronLeft;
  const start = Math.max(1, Math.min(currentPage - 1, pageCount - 2));
  const pages = Array.from({ length: Math.min(3, pageCount) }, (_, index) => start + index);
  const selectedCategory = categories.find((category) => String(category.id) === categoryId);
  const clearButton = (
    <Button variant="danger" size="sm" className={styles.clearFilters} onClick={resetFilters}
      icon={variant === 'C' ? RotateCcw : undefined} disabled={!hasActiveFilters}>
      {clearText}
    </Button>
  );

  let results;
  if (status === 'loading') {
    results = (
      <div className={styles.productGrid} aria-busy="true" aria-label={english ? 'Loading products' : 'جاري تحميل المنتجات'}>
        <Skeleton variant="card" count={6} />
      </div>
    );
  } else if (status === 'error') {
    results = (
      <EmptyState
        icon={AlertCircle}
        title={english ? 'Unable to load products' : 'تعذّر تحميل المنتجات'}
        description={english ? 'Please try again in a moment.' : 'حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل'}
        actionLabel={english ? 'Retry' : 'إعادة المحاولة'}
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  } else if (shown.length === 0) {
    results = (
      <EmptyState
        icon={ShoppingBag}
        title={english ? 'No products found' : 'لا توجد منتجات'}
        description={english ? 'Try changing or clearing the filters.' : 'لا يطابق أي منتج هذه الفلاتر، جرّب تغييرها أو امسحها'}
      />
    );
  } else {
    results = (
      <>
        <ul className={styles.productGrid} aria-label={english ? 'Products' : 'المنتجات'}>
          {pageItems.map((product) => (
            <li key={product.id} className={styles.productItem}>
              <ProductCard english={english} product={english && product.englishName ? { ...product, name: product.englishName } : product} onNavigate={() => openProduct(product.id)} />
            </li>
          ))}
        </ul>

        {pageCount > 1 ? (
          <nav className={styles.pagination} aria-label={english ? 'Product pages' : 'صفحات المنتجات'}>
            <button type="button" className={styles.pageBtn} disabled={currentPage === 1}
              aria-label={english ? 'Previous page' : 'الصفحة السابقة'} onClick={() => setPage(currentPage - 1)}>
              <Prev size={16} />
            </button>
            {pages.map((number) => (
              <button key={number} type="button" className={styles.pageBtn}
                aria-current={number === currentPage ? 'page' : undefined}
                aria-label={`${english ? 'Page' : 'الصفحة'} ${number}`} onClick={() => setPage(number)}>
                {formatCount(number)}
              </button>
            ))}
            {pages.at(-1) !== pageCount && (
              <>
                {pages.at(-1) < pageCount - 1 && <span aria-hidden="true">…</span>}
                <button type="button" className={styles.pageBtn} onClick={() => setPage(pageCount)}
                  aria-label={english ? 'Last page' : 'الصفحة الأخيرة'}>{pageCount}</button>
              </>
            )}
            <button type="button" className={styles.pageBtn} disabled={currentPage === pageCount}
              aria-label={english ? 'Next page' : 'الصفحة التالية'} onClick={() => setPage(currentPage + 1)}>
              <Next size={16} />
            </button>
          </nav>
        ) : null}
      </>
    );
  }

  const filterButton = (
    <button type="button" className={styles.mobileFilterBtn} onClick={() => { sheet.current.showModal(); setSheetOpen(true); }}>
      <SlidersHorizontal size={16} aria-hidden="true" />{filterTitle}
      {hasActiveFilters && <span className={styles.activeDot} />}
    </button>
  );
  const sort = (
    <div className={styles.sortGroup}>
      <label className={styles.sortLabel} htmlFor="shop-sort">{english ? 'Sort by' : 'ترتيب حسب'}</label>
      <select id="shop-sort" className={styles.sortSelect} value={filters.sort}
        onChange={(event) => updateFilters({ sort: event.target.value })}>
        {SORTS.map(({ value, label }) => <option key={value} value={value}>{english ? EN_SORT[value] : label}</option>)}
      </select>
    </div>
  );

  return (
    <div className={`${styles.page} smart-surface`} dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'} data-auth-theme={preferences.theme} data-shop={variant}>
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label={filterTitle}>
          <h2 className={styles.sidebarHeading}><SlidersHorizontal size={16} />{filterTitle}</h2>
          <ShopFilters key={variant + resetKey} {...controls} mode="sidebar" />
          <div className={styles.resetRow}>{clearButton}</div>
        </aside>
        <div className={styles.main}>
          <div className={styles.sortRow} ref={resultsTop}>
            {filterButton}
            <h2 className={styles.sectionTitle}>{selectedCategory
              ? <bdi>{selectedCategory.name}</bdi> : (english ? 'All products' : 'كل المنتجات')}</h2>
            {sort}
          </div>
          {results}
        </div>
      </div>
      <dialog ref={sheet} onClose={() => setSheetOpen(false)} className={styles.bottomSheet} aria-labelledby="shop-filter-title"
        onClick={(event) => { if (event.target === event.currentTarget) sheet.current.close(); }}>
        <div className={styles.sheetBody}>
          <div className={styles.sheetTop}>
            <h2 id="shop-filter-title" className={styles.sidebarHeading}>{filterTitle}</h2>
            <button type="button" className={styles.sheetClose} onClick={() => sheet.current.close()}
              aria-label={english ? 'Close filters' : 'إغلاق الفلاتر'}><X size={20} /></button>
          </div>
          {sheetOpen && <ShopFilters key={resetKey} {...controls} mode="sheet" />}
          <div className={styles.sheetActions}>
            {variant === 'C' && clearButton}
            <Button variant="primary" className={styles.viewResults} size="sm" onClick={() => sheet.current.close()}>
              {english ? 'View results' : 'عرض النتائج'}
            </Button>
            {variant !== 'C' && clearButton}
          </div>
        </div>
      </dialog>
      {import.meta.env.DEV && <ShopPrototypeSwitcher variant={variant} english={english}
        names={english ? LAYOUTS.en : LAYOUTS.ar} onChange={(layout) => commitShopState(filters, page, layout)} />}
    </div>
  );
}

export default ShopPage;
