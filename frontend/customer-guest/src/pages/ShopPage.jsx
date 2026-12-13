import { useCallback, useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, X, Star, ShoppingBag, AlertCircle } from 'lucide-react';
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
import styles from './ShopPage.module.css';

const PAGE_SIZE = 9;
const EMPTY_PRODUCTS = [];

const SORTS = [
  { value: 'newest', label: 'الأحدث', compare: (a, b) => b.createdAt - a.createdAt || b.id - a.id },
  { value: 'price-asc', label: 'السعر: من الأقل إلى الأعلى', compare: (a, b) => a.price - b.price || a.id - b.id },
  { value: 'price-desc', label: 'السعر: من الأعلى إلى الأقل', compare: (a, b) => b.price - a.price || a.id - b.id },
  { value: 'rating', label: 'الأعلى تقييمًا', compare: (a, b) => b.rating - a.rating || a.id - b.id },
];

const RATINGS = [
  { value: 0, label: 'كل التقييمات' },
  { value: 4, label: '4 فأكثر' },
  { value: 3, label: '3 فأكثر' },
];

function parsePrice(value) {
  if (value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function ShopPage({ onNavigate, onReplaceUrl, routeQuery }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const [filterOpen, setFilterOpen] = useState(false);
  const { filters, page } = useMemo(() => parseShopQuery(routeQuery), [routeQuery]);
  const [categories, setCategories] = useState([]);
  const [stores, setStores] = useState([]);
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
        // There is no public stores route: take the stores from the full list.
        if (!storeId && !categoryId) {
          const byId = new Map();
          nextProducts.forEach((product) => {
            if (product.store) byId.set(product.store.id, product.store);
          });
          setStores([...byId.values()]);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('ShopPage: products request failed', { storeId, categoryId, err });
        setLoaded({ key: requestKey, status: 'error', products: [] });
      });
    return () => controller.abort();
  }, [baseUrl, storeId, categoryId, requestKey]);

  const commitShopState = useCallback((nextFilters, nextPage) => {
    const search = serializeShopQuery(nextFilters, nextPage);
    onReplaceUrl?.(`/shop${search}`);
  }, [onReplaceUrl]);

  const updateFilters = useCallback((patch) => {
    commitShopState({ ...filters, ...patch }, 1);
  }, [commitShopState, filters]);

  const setPage = useCallback((nextPage) => {
    commitShopState(filters, nextPage);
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

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = shown.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstShown = shown.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastShown = (currentPage - 1) * PAGE_SIZE + pageItems.length;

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

  // The sidebar and the mobile sheet can both be in the page, so each copy
  // gets its own radio group names and input ids.
  const renderFilters = (idPrefix) => (
    <>
      <h2 className={styles.sidebarHeading}>الفلاتر</h2>

      {stores.length > 1 ? (
        <fieldset className={styles.filterSection}>
          <legend className={styles.filterLabel}>المتجر</legend>
          {[{ id: '', name: 'كل المتاجر' }, ...stores].map((store) => (
            <label key={store.id || 'all'} className={styles.choiceRow}>
              <input
                type="radio"
                name={`${idPrefix}-store`}
                value={String(store.id)}
                checked={storeId === String(store.id)}
                onChange={() => selectStore(String(store.id))}
              />
              <span dir="auto">{store.name}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <fieldset className={styles.filterSection}>
        <legend className={styles.filterLabel}>التصنيف</legend>
        {[{ id: '', name: 'كل التصنيفات' }, ...visibleCategories].map((cat) => (
          <label key={cat.id || 'all'} className={styles.choiceRow}>
            <input
              type="radio"
              name={`${idPrefix}-category`}
              value={String(cat.id)}
              checked={categoryId === String(cat.id)}
              onChange={() => updateFilters({ categoryId: String(cat.id) })}
            />
            <span dir="auto">{cat.name}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className={styles.filterSection}>
        <legend className={styles.filterLabel}>نطاق السعر ($)</legend>
        <div className={styles.priceRow}>
          <input
            className={styles.priceInput}
            type="number"
            inputMode="decimal"
            min="0"
            placeholder="من"
            aria-label="أدنى سعر"
            value={filters.minPrice}
            onChange={(e) => updateFilters({ minPrice: e.target.value })}
          />
          <span className={styles.priceSep} aria-hidden="true">إلى</span>
          <input
            className={styles.priceInput}
            type="number"
            inputMode="decimal"
            min="0"
            placeholder="إلى"
            aria-label="أعلى سعر"
            value={filters.maxPrice}
            onChange={(e) => updateFilters({ maxPrice: e.target.value })}
          />
        </div>
      </fieldset>

      <fieldset className={styles.filterSection}>
        <legend className={styles.filterLabel}>التقييم</legend>
        {RATINGS.map((rating) => (
          <label key={rating.value} className={styles.choiceRow}>
            <input
              type="radio"
              name={`${idPrefix}-rating`}
              checked={filters.minRating === rating.value}
              onChange={() => updateFilters({ minRating: rating.value })}
            />
            <span className={styles.starsLabel}>
              {rating.value > 0 ? (
                <Star size={12} fill="var(--color-gold)" stroke="var(--color-gold)" strokeWidth={1.5} aria-hidden="true" />
              ) : null}
              {rating.label}
            </span>
          </label>
        ))}
      </fieldset>

      <div className={styles.filterSection}>
        <label className={styles.choiceRow}>
          <input
            type="checkbox"
            checked={filters.inStockOnly}
            onChange={(e) => updateFilters({ inStockOnly: e.target.checked })}
          />
          المتوفر فقط
        </label>
      </div>

      <Button variant="outline" full size="sm" onClick={resetFilters} disabled={!hasActiveFilters}>
        مسح الفلاتر
      </Button>
    </>
  );

  let results;
  if (status === 'loading') {
    results = (
      <div className={styles.productGrid} aria-busy="true" aria-label="جاري تحميل المنتجات">
        <Skeleton variant="card" count={6} />
      </div>
    );
  } else if (status === 'error') {
    results = (
      <EmptyState
        icon={AlertCircle}
        title="تعذّر تحميل المنتجات"
        description="حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل"
        actionLabel="إعادة المحاولة"
        onAction={() => setReloadKey((key) => key + 1)}
      />
    );
  } else if (shown.length === 0) {
    results = (
      <EmptyState
        icon={ShoppingBag}
        title="لا توجد منتجات"
        description="لا يطابق أي منتج هذه الفلاتر، جرّب تغييرها أو امسحها"
        actionLabel={hasActiveFilters ? 'مسح الفلاتر' : undefined}
        onAction={hasActiveFilters ? resetFilters : undefined}
      />
    );
  } else {
    results = (
      <>
        <ul className={styles.productGrid} aria-label="المنتجات">
          {pageItems.map((product) => (
            <li key={product.id} className={styles.productItem}>
              <ProductCard product={product} onNavigate={() => openProduct(product.id)} />
            </li>
          ))}
        </ul>

        {pageCount > 1 ? (
          <nav className={styles.pagination} aria-label="صفحات المنتجات">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((number) => (
              <button
                key={number}
                type="button"
                className={`${styles.pageBtn} ${number === currentPage ? styles.pageBtnActive : ''}`}
                aria-current={number === currentPage ? 'page' : undefined}
                aria-label={`الصفحة ${formatCount(number)}`}
                onClick={() => setPage(number)}
              >
                {formatCount(number)}
              </button>
            ))}
          </nav>
        ) : null}
      </>
    );
  }

  return (
    <div className={styles.page}>
      <SectionHeader title="المتجر" subtitle="اكتشف كل منتجات الفن الدمشقي الأصيل" />

      {/* Mobile filter button */}
      <button
        type="button"
        className={styles.mobileFilterBtn}
        onClick={() => setFilterOpen(true)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        الفلاتر
        {hasActiveFilters ? <span className={styles.activeDot} aria-hidden="true" /> : null}
      </button>

      {/* Mobile backdrop + bottom sheet */}
      {filterOpen ? (
        <>
          <div
            className={styles.backdrop}
            onClick={() => setFilterOpen(false)}
            aria-hidden="true"
          />
          <div className={styles.bottomSheet} role="dialog" aria-modal="true" aria-label="الفلاتر">
            <button
              type="button"
              className={styles.sheetClose}
              onClick={() => setFilterOpen(false)}
              aria-label="إغلاق الفلاتر"
            >
              <X size={20} />
            </button>
            {renderFilters('sheet')}
            <Button variant="primary" full size="sm" onClick={() => setFilterOpen(false)}>
              عرض النتائج
            </Button>
          </div>
        </>
      ) : null}

      <div className={styles.layout}>
        {/* Desktop sidebar */}
        <aside className={styles.sidebar} aria-label="فلاتر المتجر">
          {renderFilters('sidebar')}
        </aside>

        {/* Main */}
        <div className={styles.main}>
          <div className={styles.sortRow}>
            <span className={styles.resultCount} role="status">
              {status === 'ready'
                ? shown.length === 0
                  ? 'لا نتائج'
                  : `عرض ${formatCount(firstShown)}–${formatCount(lastShown)} من ${formatCount(shown.length)} منتج`
                : ''}
            </span>
            <div className={styles.sortGroup}>
              <label className={styles.sortLabel} htmlFor="shop-sort">
                ترتيب حسب
              </label>
              <select
                id="shop-sort"
                className={styles.sortSelect}
                value={filters.sort}
                onChange={(e) => updateFilters({ sort: e.target.value })}
              >
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {results}
        </div>
      </div>
    </div>
  );
}

export default ShopPage;
