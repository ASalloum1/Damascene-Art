import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Layers, PackageOpen } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { PageHero } from '../components/PageHero.jsx';
import { ProductCard, ProductCardSkeleton } from '../components/ProductCard.jsx';
import { CategoryCard, CategoryCardSkeleton } from '../components/CategoryCard.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { StoreSurface } from '../components/StoreSurface.jsx';
import { categoryLabel, fetchCategories, fetchCategoryProducts } from '../api/catalogApi.js';
import styles from './CategoryPage.module.css';

const COPY = {
  ar: {
    category: 'التصنيف',
    categories: 'التصنيفات',
    choose: 'اختر تصنيفًا لتتصفّح منتجاته',
    products: 'المنتجات',
    loading: 'جارٍ تحميل المنتجات',
    errorTitle: 'تعذّر تحميل التصنيف',
    errorText: 'حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل',
    noCategories: 'لا توجد تصنيفات بعد',
    emptyTitle: 'لا توجد منتجات في هذا التصنيف',
    emptyText: 'لم تُضف منتجات إلى هذا التصنيف بعد، تصفّح بقية المتجر',
    shop: 'الذهاب إلى المتجر',
  },
  en: {
    category: 'Category',
    categories: 'Categories',
    choose: 'Choose a category to browse its products',
    products: 'Products',
    loading: 'Loading products',
    errorTitle: 'Could not load the category',
    errorText: 'We could not reach the store. Please try again in a moment.',
    noCategories: 'No categories yet',
    emptyTitle: 'No products in this category',
    emptyText: 'Nothing has been added here yet. Browse the rest of the shop.',
    shop: 'Go to the shop',
  },
};

/**
 * One category's products from GET categories/{category}/products.
 * Opened without a category (params.categoryId), for example from a product's
 * breadcrumb, it lists the categories to choose from instead.
 */
export function CategoryPage({ onNavigate, onNotFound, onTitleChange, params }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const english = useAuthPreferences().preferences.language === 'en';
  const t = COPY[english ? 'en' : 'ar'];
  const categoryId = params?.categoryId ?? null;
  // The last finished request: { key, status, category, products, categories }.
  const [loaded, setLoaded] = useState({ key: null });
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${categoryId ?? ''}|${reloadKey}`;

  useEffect(() => {
    const controller = new AbortController();

    const request = categoryId
      ? fetchCategoryProducts(baseUrl, categoryId, controller.signal).then(({ category, products }) => ({
          key: requestKey,
          status: 'ready',
          category,
          products,
          categories: [],
        }))
      : fetchCategories(baseUrl, controller.signal).then((categories) => ({
          key: requestKey,
          status: 'ready',
          category: null,
          products: [],
          categories,
        }));

    request
      .then(setLoaded)
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('CategoryPage: request failed', { categoryId, err });
        setLoaded({
          key: requestKey,
          status: err.status === 404 ? 'missing' : 'error',
          category: null,
          products: [],
          categories: [],
        });
      });
    return () => controller.abort();
  }, [baseUrl, categoryId, requestKey]);

  // A deleted or inactive category is not found: the app shows its 404 page here (#324).
  // A layout effect swaps the page before the browser paints, so the category header never
  // shows for a frame on its way to the 404 page.
  const missing = loaded.key === requestKey && loaded.status === 'missing';
  useLayoutEffect(() => {
    if (missing) onNotFound?.();
  }, [missing, onNotFound]);

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  const openProduct = (productId) => {
    setSelectedProductId(productId);
    onNavigate?.('product', { productId });
  };

  const current = loaded.key === requestKey;
  const status = current ? loaded.status : 'loading';
  const category = current ? loaded.category : null;
  const products = current ? loaded.products : [];
  const categories = current ? loaded.categories : [];

  // The page title follows the interface language without loading the category again (#327).
  const loadedTitle = current && status === 'ready' ? categoryLabel(category, english) : null;
  useEffect(() => {
    if (loadedTitle !== null) onTitleChange?.(loadedTitle);
  }, [loadedTitle, onTitleChange]);

  const title = categoryId
    ? (category ? categoryLabel(category, english) : null) ?? params?.categoryName ?? t.category
    : t.categories;
  // No supplying branch for customers (ADR 0041).
  const subtitle = categoryId ? null : t.choose;

  // The 404 page replaces this one before it paints; render nothing meanwhile.
  if (status === 'missing') return null;

  let body;
  if (status === 'loading') {
    body = (
      <div className={styles.grid} aria-busy="true" aria-label={t.loading}>
        {categoryId
          ? Array.from({ length: 8 }, (_, index) => <ProductCardSkeleton key={index} />)
          : Array.from({ length: 4 }, (_, index) => <CategoryCardSkeleton key={index} />)}
      </div>
    );
  } else if (status === 'error') {
    body = <LoadErrorCard title={t.errorTitle} description={t.errorText} onRetry={retry} />;
  } else if (!categoryId) {
    body = categories.length === 0 ? (
      <EmptyState icon={Layers} title={t.noCategories} />
    ) : (
      <div className={styles.grid}>
        {categories.map((cat) => (
          <CategoryCard
            key={cat.id}
            id={cat.id}
            name={categoryLabel(cat, english)}
            icon={Layers}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    );
  } else if (products.length === 0) {
    body = (
      <EmptyState
        icon={PackageOpen}
        title={t.emptyTitle}
        description={t.emptyText}
        actionLabel={t.shop}
        onAction={() => onNavigate?.('shop')}
      />
    );
  } else {
    body = (
      <div className={styles.grid}>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} onNavigate={() => openProduct(product.id)} />
        ))}
      </div>
    );
  }

  return (
    <StoreSurface className={styles.page}>
      <PageHero icon={Layers} title={category?.name || params?.categoryName ? <bdi>{title}</bdi> : title} subtitle={subtitle} />
      <div className={styles.container}>
        {/* The heading level between the page's title and the product names. */}
        {categoryId ? <h2 className="visually-hidden">{t.products}</h2> : null}
        {body}
      </div>
    </StoreSurface>
  );
}

export default CategoryPage;
