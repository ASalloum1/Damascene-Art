import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Layers, PackageOpen, AlertCircle } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { PageHero } from '../components/PageHero.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { CategoryCard } from '../components/CategoryCard.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { categoryLabel, fetchCategories, fetchCategoryProducts } from '../api/catalogApi.js';
import styles from './CategoryPage.module.css';

/**
 * One category's products from GET categories/{category}/products.
 * Opened without a category (params.categoryId), for example from a product's
 * breadcrumb, it lists the categories to choose from instead.
 */
export function CategoryPage({ onNavigate, onNotFound, onTitleChange, params }) {
  const { baseUrl, setSelectedProductId } = useApi();
  const english = useAuthPreferences().preferences.language === 'en';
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
    ? (category ? categoryLabel(category, english) : null) ?? params?.categoryName ?? 'التصنيف'
    : 'التصنيفات';
  // No supplying branch for customers (ADR 0041).
  const subtitle = categoryId ? null : 'اختر تصنيفًا لتتصفّح منتجاته';

  // The 404 page replaces this one before it paints; render nothing meanwhile.
  if (status === 'missing') return null;

  let body;
  if (status === 'loading') {
    body = (
      <div className={styles.grid} aria-busy="true" aria-label="جاري تحميل المنتجات">
        <Skeleton variant="card" count={categoryId ? 8 : 4} />
      </div>
    );
  } else if (status === 'error') {
    body = (
      <EmptyState
        icon={AlertCircle}
        title="تعذّر تحميل التصنيف"
        description="حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل"
        actionLabel="إعادة المحاولة"
        onAction={retry}
      />
    );
  } else if (!categoryId) {
    body = categories.length === 0 ? (
      <EmptyState icon={Layers} title="لا توجد تصنيفات بعد" />
    ) : (
      <div className={styles.grid}>
        {categories.map((cat) => (
          <CategoryCard
            key={cat.id}
            name={categoryLabel(cat, english)}
            icon={Layers}
            onClick={() => onNavigate?.('category', { categoryId: cat.id, categoryName: categoryLabel(cat, english) })}
          />
        ))}
      </div>
    );
  } else if (products.length === 0) {
    body = (
      <EmptyState
        icon={PackageOpen}
        title="لا توجد منتجات في هذا التصنيف"
        description="لم تُضف منتجات إلى هذا التصنيف بعد، تصفّح بقية المتجر"
        actionLabel="الذهاب إلى المتجر"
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
    <div className={styles.page}>
      <PageHero icon={Layers} title={category?.name || params?.categoryName ? <bdi>{title}</bdi> : title} subtitle={subtitle} />
      <div className={styles.container}>{body}</div>
    </div>
  );
}

export default CategoryPage;
