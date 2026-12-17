// Shop prototype: sidebar A, inline filters B, photo categories C on /shop?variant=.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, X, ShoppingBag, AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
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
import { ShopFilters, CategoryRail } from './ShopFiltersPrototype.jsx';
import '../styles/smartSurface.css';
import styles from './ShopPage.module.css';

const LAYOUTS = {
  ar: { A: 'فلاتر جانبية', B: 'شريط الفلاتر', C: 'تصفّح بالصور' },
  en: { A: 'Sidebar', B: 'Filter bar', C: 'Photo categories' },
};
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
  const names = english ? LAYOUTS.en : LAYOUTS.ar;
  const variant = Object.hasOwn(names, routeQuery?.variant) ? routeQuery.variant : 'A';
  const pageSize = variant === 'A' ? 9 : 12;
  const sheet = useRef(null);
  const resultsTop = useRef(null);
  const { filters, page } = useMemo(() => parseShopQuery(routeQuery), [routeQuery]);
  const [categories, setCategories] = useState([]);
  const [catalog, setCatalog] = useState(null);
  const stores = useMemo(() => {
    const byId = new Map();
    for (const product of catalog ?? []) {
      if (product.store) byId.set(product.store.id, product.store);
    }
    return [...byId.values()];
  }, [catalog]);
  // The last finished products request: { key, status: 'ready' | 'error', products }.
  const [loaded, setLoaded] = useState({ key: null, status: 'loading', products: [] });
  const [reloadKey, setReloadKey] = useState(0);

  const { storeId, categoryId } = filters;
  const requestKey = `${storeId}|${categoryId}|${reloadKey}`;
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

  // Products, filtered on the server by store and category.
  useEffect(() => {
    const controller = new AbortController();
    searchProducts(baseUrl, { storeId, categoryId }, controller.signal)
      .then((nextProducts) => {
        setLoaded({ key: requestKey, status: 'ready', products: nextProducts });
        if (!storeId && !categoryId) setCatalog(nextProducts);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('ShopPage: products request failed', { storeId, categoryId, err });
        setLoaded({ key: requestKey, status: 'error', products: [] });
      });
    return () => controller.abort();
  }, [baseUrl, storeId, categoryId, requestKey]);

  // A filtered deep link also needs the complete store list and the category photos.
  const needCatalog = !catalog && Boolean(storeId || categoryId);
  useEffect(() => {
    if (!needCatalog) return;
    const controller = new AbortController();
    searchProducts(baseUrl, {}, controller.signal).then(setCatalog).catch((err) => {
      if (!controller.signal.aborted) console.error('ShopPage: catalog request failed', err);
    });
    return () => controller.abort();
  }, [baseUrl, needCatalog]);

  const commitShopState = useCallback((nextFilters, nextPage, layout = variant) => {
    const search = new URLSearchParams(serializeShopQuery(nextFilters, nextPage));
    search.set('variant', layout);
    onReplaceUrl?.(`/shop?${search}`);
  }, [onReplaceUrl, variant]);

  const updateFilters = useCallback((patch) => {
    commitShopState({ ...filters, ...patch }, 1);
  }, [commitShopState, filters]);

  const setPage = useCallback((nextPage) => {
    commitShopState(filters, nextPage);
    resultsTop.current?.scrollIntoView({ block: 'start' });
  }, [commitShopState, filters]);

  const resetFilters = () => {
    commitShopState({ ...DEFAULT_SHOP_FILTERS, sort: filters.sort }, 1);
  };

  const visibleCategories = storeId
    ? categories.filter((cat) => String(cat.storeId) === storeId)
    : categories;

  const selectStore = (nextStoreId) => {
    const category = categories.find((cat) => String(cat.id) === categoryId);
    const keepCategory = !nextStoreId || !category || String(category.storeId) === nextStoreId;
    updateFilters({ storeId: nextStoreId, categoryId: keepCategory ? categoryId : '' });
  };

  const shown = useMemo(() => {
    const min = parsePrice(filters.minPrice);
    const max = parsePrice(filters.maxPrice);
    const sort = SORTS.find((option) => option.value === filters.sort) ?? SORTS[0];
    return products
      .filter((product) =>
        (min === null || product.price >= min)
        && (max === null || product.price <= max)
        && product.rating >= filters.minRating
        && (!filters.inStockOnly || product.inStock))
      .sort(sort.compare);
  }, [products, filters]);

  const pageCount = Math.max(1, Math.ceil(shown.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageItems = shown.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const firstShown = shown.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastShown = (currentPage - 1) * pageSize + pageItems.length;

  const hasActiveFilters =
    storeId !== '' ||
    categoryId !== '' ||
    filters.minPrice !== '' ||
    filters.maxPrice !== '' ||
    filters.minRating !== 0 ||
    filters.inStockOnly;

  const openProduct = (productId) => {
    setSelectedProductId(productId);
    onNavigate?.('product', { productId });
  };

  const controls = { stores, categories: visibleCategories, filters, updateFilters, selectStore, english };
  const filterTitle = english ? 'Filters' : 'الفلاتر';
  const clearText = english ? 'Clear filters' : 'مسح الفلاتر';
  const Prev = english ? ChevronLeft : ChevronRight;
  const Next = english ? ChevronRight : ChevronLeft;
  const start = Math.max(1, Math.min(currentPage - 1, pageCount - 2));
  const pages = Array.from({ length: Math.min(3, pageCount) }, (_, index) => start + index);
  const selectedStore = stores.find((store) => String(store.id) === storeId);
  const selectedCategory = categories.find((category) => String(category.id) === categoryId);
  const chips = [
    storeId && [selectedStore?.name ?? storeId, { storeId: '' }],
    categoryId && [selectedCategory?.name ?? categoryId, { categoryId: '' }],
    filters.minPrice && [`${english ? 'From' : 'من'} ${filters.minPrice} $`, { minPrice: '' }],
    filters.maxPrice && [`${english ? 'Up to' : 'حتى'} ${filters.maxPrice} $`, { maxPrice: '' }],
    filters.minRating > 0 && [`${filters.minRating} ${english ? 'stars & up' : 'نجوم فأكثر'}`, { minRating: 0 }],
    filters.inStockOnly && [english ? 'In stock' : 'المتوفر فقط', { inStockOnly: false }],
  ].filter(Boolean);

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
        actionLabel={hasActiveFilters ? clearText : undefined}
        onAction={hasActiveFilters ? resetFilters : undefined}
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

  const count = status === 'ready' && (
    <span className={styles.resultCount} role="status">
      {shown.length ? <>
        <bdi dir="ltr">{formatCount(firstShown)}–{formatCount(lastShown)}</bdi>
        {english ? ' of ' : ' من '}<strong>{formatCount(shown.length)}</strong>{english ? ' products' : ' منتج'}
      </> : (english ? 'No results' : 'لا نتائج')}
    </span>
  );
  const filterButton = (
    <button type="button" className={styles.mobileFilterBtn} onClick={() => sheet.current.showModal()}>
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
      <div className={styles.masthead}>
        <SectionHeader title={english ? 'Shop' : 'المتجر'} align={variant === 'B' ? 'center' : 'start'} />
        {count}
      </div>
      {variant === 'C' && (
        <CategoryRail {...controls} catalog={catalog ?? EMPTY_PRODUCTS} />
      )}
      <div className={styles.layout}>
        {variant === 'A' && (
          <aside className={styles.sidebar} aria-label={filterTitle}>
            <h2 className={styles.sidebarHeading}><SlidersHorizontal size={16} />{filterTitle}</h2>
            <ShopFilters {...controls} mode="sidebar" />
          </aside>
        )}
        <div className={styles.main}>
          {variant === 'B' && <ShopFilters {...controls} mode="bar" />}
          <div className={styles.sortRow} ref={resultsTop}>
            {filterButton}
            {variant !== 'C' && <h2 className={styles.sectionTitle}>{selectedCategory
              ? <bdi>{selectedCategory.name}</bdi> : (english ? 'All products' : 'كل المنتجات')}</h2>}
            {sort}
          </div>
          {hasActiveFilters && (
            <div className={styles.chips}>
              {chips.map(([text, patch]) => (
                <button key={Object.keys(patch)[0]} type="button" onClick={() => updateFilters(patch)}
                  aria-label={`${english ? 'Remove' : 'إزالة'} ${text}`}>
                  <bdi>{text}</bdi><X size={14} />
                </button>
              ))}
              <button type="button" onClick={resetFilters}>{clearText}</button>
            </div>
          )}
          {results}
        </div>
      </div>
      <dialog ref={sheet} className={styles.bottomSheet} aria-labelledby="shop-filter-title"
        onClick={(event) => { if (event.target === event.currentTarget) sheet.current.close(); }}>
        <div className={styles.sheetBody}>
          <div className={styles.sheetTop}>
            <h2 id="shop-filter-title" className={styles.sidebarHeading}>{filterTitle}</h2>
            <button type="button" className={styles.sheetClose} onClick={() => sheet.current.close()}
              aria-label={english ? 'Close filters' : 'إغلاق الفلاتر'}><X size={20} /></button>
          </div>
          <ShopFilters {...controls} mode="sheet" />
          <div className={styles.sheetActions}>
            <Button className="smart-outline" variant="outline" size="sm" onClick={resetFilters}
              disabled={!hasActiveFilters}>{clearText}</Button>
            <Button variant="primary" size="sm" onClick={() => sheet.current.close()}>
              {english ? 'View results' : 'عرض النتائج'} {status === 'ready' && <bdi>({shown.length})</bdi>}
            </Button>
          </div>
        </div>
      </dialog>
      {import.meta.env.DEV && <ShopPrototypeSwitcher variant={variant} names={names} english={english}
        onChange={(layout) => commitShopState(filters, 1, layout)} />}
    </div>
  );
}

export default ShopPage;
