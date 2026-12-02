import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  Pencil,
  EyeOff,
  Trash2,
  Star,
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Package,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import DataTable from '../../components/ui/DataTable.jsx';
import Badge from '../../components/ui/Badge.jsx';
import FilterBar from '../../components/ui/FilterBar.jsx';
import ActionMenu from '../../components/ui/ActionMenu.jsx';
import ConfirmModal from '../../components/ui/ConfirmModal.jsx';
import Button from '../../components/ui/Button.jsx';
import InputField from '../../components/ui/InputField.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import Modal from '../../components/ui/Modal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import ProductGalleryEditor from '../../../../shared/ProductGalleryEditor.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  ApiError,
  createProduct,
  deleteProduct,
  describeApiError,
  fetchCategories,
  fetchProducts,
  fetchStores,
  updateProduct,
  updateProductStatus,
} from '../../api/adminApi.js';
import { formatCurrency, toArabicNum } from '../../utils/formatters.js';
import * as productImagesApi from '../../api/productImagesApi.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import styles from './ProductsManagement.module.css';

// Keyed by the backend's normalized product status (ApiPresenter::normalizeProductStatus).
const STATUS_VARIANT = {
  active:       'success',
  hidden:       'default',
  out_of_stock: 'danger',
};

const STATUS_OPTIONS = [
  { value: 'active',       label: 'نشط' },
  { value: 'hidden',       label: 'مخفي' },
  { value: 'out_of_stock', label: 'نفد المخزون' },
];

// Categories are free text per store, so badges cycle through variants by id.
const CATEGORY_VARIANTS = ['info', 'gold', 'purple', 'warning', 'default'];

const PAGE_SIZE = 10;

const PRODUCT_GALLERY_ICONS = { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 };

const INITIAL_PRODUCT_FORM = {
  name: '',
  storeId: '',
  categoryId: '',
  price: '',
  quantity: '',
  status: 'active',
};

// Backend validation keys → form fields.
const SERVER_FIELD = {
  name: 'name',
  store_id: 'storeId',
  category_id: 'categoryId',
  price: 'price',
  new_price: 'price',
  old_price: 'price',
  quantity: 'quantity',
  amount: 'quantity',
  status: 'status',
};

/** One item of GET /api/admin/products → a table row. */
function toRow(product) {
  return {
    id: product.id,
    name: product.name,
    storeId: product.store?.id ?? '',
    store: product.store?.name || '—',
    categoryId: product.category?.id ?? '',
    category: product.category?.name || '—',
    price: Number(product.price || 0),
    oldPrice: Number(product.old_price ?? product.price ?? 0),
    stock: Number(product.stock || 0),
    rating: Number(product.rating || 0),
    status: product.status_label,
    statusKey: product.status,
    image: product.image,
    images: Array.isArray(product.images) ? product.images : [],
  };
}

function validateForm(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = 'أدخل اسم المنتج';
  if (!form.storeId) errors.storeId = 'اختر المتجر';
  if (!form.categoryId) errors.categoryId = 'اختر التصنيف';
  if (form.price === '' || !(Number(form.price) >= 0)) {
    errors.price = 'أدخل سعرًا صالحًا (صفر أو أكثر)';
  }
  if (form.quantity === '' || !Number.isInteger(Number(form.quantity)) || Number(form.quantity) < 0) {
    errors.quantity = 'أدخل كمية صحيحة (صفر أو أكثر)';
  }
  return errors;
}

function serverFieldErrors(error) {
  const errors = error instanceof ApiError && error.status === 422 ? error.body?.errors : null;
  if (!errors || typeof errors !== 'object') return {};
  const mapped = {};
  for (const key of Object.keys(errors)) {
    const field = SERVER_FIELD[key];
    if (field) mapped[field] = 'القيمة غير مقبولة، راجعها';
  }
  return mapped;
}

export default function ProductsManagementPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { showToast } = useToast();

  const [products, setProducts]       = useState([]);
  const [stores, setStores]           = useState([]);
  const [categories, setCategories]   = useState([]);
  const [isLoading, setIsLoading]     = useState(true);
  const [loadError, setLoadError]     = useState(null);
  const [reloadKey, setReloadKey]     = useState(0);

  const [search, setSearch]           = useState('');
  const [storeFilter, setStore]       = useState('');
  const [categoryFilter, setCategory] = useState('');
  const [statusFilter, setStatus]     = useState('');
  const [priceFilter, setPrice]       = useState('');
  const [page, setPage]               = useState(1);
  const [pageSize, setPageSize]       = useState(PAGE_SIZE);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [targetProduct, setTarget]    = useState(null);
  const [isDeleting, setIsDeleting]   = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [viewMode, setViewMode]       = useState('table'); // 'table' | 'grid'
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [productForm, setProductForm] = useState({ ...INITIAL_PRODUCT_FORM });
  const [formErrors, setFormErrors]   = useState({});
  const [editingProduct, setEditingProduct] = useState(null);
  const [selectedImages, setSelectedImages] = useState([]);
  const [isSubmittingProduct, setIsSubmittingProduct] = useState(false);
  const [viewOpen, setViewOpen]       = useState(false);
  const [viewProduct, setViewProduct] = useState(null);

  // Products, stores and categories load together; a mutation bumps reloadKey.
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };

    Promise.all([fetchProducts(options), fetchStores(options), fetchCategories(options)])
      .then(([productsData, storesData, categoriesData]) => {
        setProducts((productsData?.products || []).map(toRow));
        setStores(storesData?.stores || []);
        setCategories(categoriesData?.categories || []);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('ProductsManagementPage: loading products failed', error);
        setLoadError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  const storeOptions = useMemo(
    () => stores.map((s) => ({ value: String(s.id), label: s.name })),
    [stores]
  );

  const categoryFilterOptions = useMemo(
    () =>
      Array.from(new Set(products.map((p) => p.category).filter((c) => c && c !== '—')))
        .map((c) => ({ value: c, label: c })),
    [products]
  );

  const formCategoryOptions = useMemo(
    () =>
      categories
        .filter((c) => String(c.store_id) === String(productForm.storeId))
        .map((c) => ({ value: String(c.id), label: c.name })),
    [categories, productForm.storeId]
  );

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const matchSearch   = !search || p.name.toLowerCase().includes(search.trim().toLowerCase());
      const matchStore    = !storeFilter || String(p.storeId) === storeFilter;
      const matchCategory = !categoryFilter || p.category === categoryFilter;
      const matchStatus   = !statusFilter || p.statusKey === statusFilter;
      const matchPrice    = !priceFilter || (() => {
        if (priceFilter === 'lt100')       return p.price < 100;
        if (priceFilter === '100-500')     return p.price >= 100 && p.price <= 500;
        if (priceFilter === '500-1000')    return p.price >= 500 && p.price <= 1000;
        if (priceFilter === 'gt1000')      return p.price > 1000;
        return true;
      })();
      return matchSearch && matchStore && matchCategory && matchStatus && matchPrice;
    });
  }, [products, search, storeFilter, categoryFilter, statusFilter, priceFilter]);

  const pagedRows = filtered.slice((page - 1) * pageSize, page * pageSize);

  function resetFilters() {
    setSearch(''); setStore(''); setCategory(''); setStatus(''); setPrice('');
    setPage(1);
  }

  function openDelete(product) {
    setTarget(product);
    setConfirmOpen(true);
  }

  async function handleDelete() {
    if (!targetProduct) return;
    setIsDeleting(true);
    try {
      await deleteProduct(targetProduct.id);
      showToast({ message: `تم حذف المنتج: ${targetProduct.name}`, type: 'success' });
      setSelectedIds((ids) => ids.filter((id) => id !== targetProduct.id));
      setConfirmOpen(false);
      setTarget(null);
      reload();
    } catch (error) {
      console.error(`ProductsManagementPage.handleDelete: product ${targetProduct.id}`, error);
      showToast({ message: describeApiError(error, 'تعذّر حذف المنتج'), type: 'error' });
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleToggleHidden(product) {
    const nextStatus = product.statusKey === 'hidden' ? 'active' : 'hidden';
    try {
      await updateProductStatus(product.id, nextStatus);
      showToast({
        message: nextStatus === 'hidden' ? `تم إخفاء المنتج: ${product.name}` : `تم إظهار المنتج: ${product.name}`,
        type: 'success',
      });
      reload();
    } catch (error) {
      console.error(`ProductsManagementPage.handleToggleHidden: product ${product.id}`, error);
      showToast({ message: describeApiError(error, 'تعذّر تغيير حالة المنتج'), type: 'error' });
    }
  }

  function handleAddProductClick() {
    setEditingProduct(null);
    setSelectedImages([]);
    setFormErrors({});
    setProductForm({ ...INITIAL_PRODUCT_FORM });
    setIsAddingProduct(true);
  }

  function handleCancelAddProduct() {
    setIsAddingProduct(false);
    setEditingProduct(null);
    setSelectedImages([]);
    setFormErrors({});
    setProductForm({ ...INITIAL_PRODUCT_FORM });
  }

  function updateField(field, value) {
    setProductForm((f) => ({
      ...f,
      [field]: value,
      // Categories belong to one store: picking another store clears the category.
      ...(field === 'storeId' ? { categoryId: '' } : null),
    }));
    setFormErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  async function handleSaveProduct(event) {
    event?.preventDefault();
    const errors = validateForm(productForm);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const price = Number(productForm.price);
    const fields = {
      name: productForm.name.trim(),
      store_id: Number(productForm.storeId),
      category_id: Number(productForm.categoryId),
      price,
      quantity: Number(productForm.quantity),
      status: productForm.status,
    };

    const payload = selectedImages.length > 0 ? (() => {
      const formData = new FormData();
      Object.entries(fields).forEach(([key, value]) => formData.append(key, String(value)));
      selectedImages.forEach((file) => formData.append('images[]', file));
      return formData;
    })() : fields;

    setIsSubmittingProduct(true);
    try {
      if (editingProduct === null) {
        await createProduct(payload);
        showToast({ message: `تم إضافة المنتج "${fields.name}" بنجاح`, type: 'success' });
      } else {
        // `price` sets new_price. A product with no discount (old = new)
        // keeps old_price in step so the edit does not invent a discount;
        // a discounted product keeps its old_price.
        const hadDiscount = editingProduct.oldPrice > editingProduct.price;
        const updateFields = hadDiscount ? fields : { ...fields, old_price: price };
        const updatePayload = selectedImages.length > 0 ? (() => {
          const formData = new FormData();
          Object.entries(updateFields).forEach(([key, value]) => formData.append(key, String(value)));
          selectedImages.forEach((file) => formData.append('images[]', file));
          return formData;
        })() : updateFields;
        await updateProduct(editingProduct.id, updatePayload);
        showToast({ message: `تم تحديث المنتج "${fields.name}" بنجاح`, type: 'success' });
      }
      handleCancelAddProduct();
      reload();
    } catch (error) {
      const action = editingProduct === null ? 'create' : `update ${editingProduct.id}`;
      console.error(`ProductsManagementPage.handleSaveProduct: ${action} failed`, error);
      setFormErrors(serverFieldErrors(error));
      showToast({
        message: describeApiError(error, editingProduct === null ? 'تعذّر إضافة المنتج' : 'تعذّر تحديث المنتج'),
        type: 'error',
      });
    } finally {
      setIsSubmittingProduct(false);
    }
  }

  function handleViewProduct(product) {
    setViewProduct(product);
    setViewOpen(true);
  }

  function handleEditProduct(product) {
    setEditingProduct(product);
    setSelectedImages([]);
    setFormErrors({});
    setProductForm({
      name: product.name,
      storeId: String(product.storeId),
      categoryId: String(product.categoryId),
      price: String(product.price),
      quantity: String(product.stock),
      status: product.statusKey || 'active',
    });
    setIsAddingProduct(true);
  }

  function categoryBadge(row) {
    if (!row?.category || row.category === '—') return '—';
    const variant = CATEGORY_VARIANTS[Number(row.categoryId) % CATEGORY_VARIANTS.length] || 'default';
    return <Badge text={row.category} variant={variant} />;
  }

  function renderStars(rating) {
    const full = Math.floor(rating);
    return (
      <div className={styles.stars}>
        {Array.from({ length: 5 }, (_, i) => (
          <Star
            key={i}
            size={12}
            strokeWidth={1.5}
            className={i < full ? styles.starFilled : styles.starEmpty}
          />
        ))}
        <span className={styles.ratingVal}>{toArabicNum(rating.toFixed(1))}</span>
      </div>
    );
  }

  const headers = [
    {
      key: 'image',
      label: 'الصورة',
      render: (_, row) => (
        <div
          className={`${styles.imagePlaceholder} skeleton-shimmer`}
          role="img"
          aria-label={`صورة المنتج ${row.name}`}
        >
          <Package size={18} strokeWidth={1.5} />
        </div>
      ),
    },
    { key: 'name', label: 'اسم المنتج', sortable: true },
    { key: 'store', label: 'المتجر' },
    {
      key: 'category',
      label: 'التصنيف',
      render: (_, row) => categoryBadge(row),
    },
    {
      key: 'price',
      label: 'السعر',
      sortable: true,
      render: (val) => formatCurrency(val),
    },
    {
      key: 'stock',
      label: 'المخزون',
      sortable: true,
      render: (val) => (
        <span className={val < 5 ? styles.lowStock : ''}>{toArabicNum(val)}</span>
      ),
    },
    {
      key: 'rating',
      label: 'التقييم',
      sortable: true,
      render: (val) => renderStars(val),
    },
    {
      key: 'status',
      label: 'الحالة',
      render: (val, row) => <Badge text={val} variant={STATUS_VARIANT[row.statusKey] || 'default'} />,
    },
    {
      key: 'actions',
      label: 'إجراءات',
      render: (_, row) => (
        <ActionMenu
          actions={[
            { label: 'عرض', icon: Eye, onClick: () => handleViewProduct(row) },
            { label: 'تعديل', icon: Pencil, onClick: () => handleEditProduct(row) },
            {
              label: row.statusKey === 'hidden' ? 'إظهار' : 'إخفاء',
              icon: EyeOff,
              onClick: () => handleToggleHidden(row),
            },
            { label: 'حذف', icon: Trash2, danger: true, onClick: () => openDelete(row) },
          ]}
        />
      ),
    },
  ];

  if (isAddingProduct) {
    const isEditMode = editingProduct !== null;
    const pageTitle = isEditMode
      ? `تعديل المنتج: ${editingProduct.name}`
      : 'إضافة منتج جديد';
    const pageSubtitle = isEditMode
      ? 'حدّث بيانات المنتج'
      : 'أدخل بيانات المنتج الكاملة';
    const submitLabel = isEditMode ? 'حفظ التغييرات' : 'إضافة المنتج';
    const noCategories = Boolean(productForm.storeId) && formCategoryOptions.length === 0;

    return (
      <div className={`${styles.page} page-enter`}>
        {/* Add / Edit Product Page Header */}
        <div className={styles.pageHeader}>
          <div className={styles.headerTitleGroup}>
            <button
              className={styles.backButton}
              onClick={handleCancelAddProduct}
              aria-label="رجوع"
            >
              <ArrowRight size={20} />
            </button>
            <div>
              <h1 className={styles.pageTitle}>{pageTitle}</h1>
              <p className={styles.pageSubtitle}>{pageSubtitle}</p>
            </div>
          </div>
        </div>

        {/* Add / Edit Product Form */}
        <form className={styles.formContainer} onSubmit={handleSaveProduct} noValidate>
          <div className={styles.formContent}>
            <div className={styles.formFields}>
              <InputField
                label="اسم المنتج"
                placeholder="أدخل اسم المنتج"
                value={productForm.name}
                onChange={(e) => updateField('name', e.target.value)}
                error={formErrors.name}
                required
              />
              <SelectField
                label="اسم المتجر"
                placeholder="اختر المتجر"
                value={productForm.storeId}
                onChange={(e) => updateField('storeId', e.target.value)}
                options={storeOptions}
                error={formErrors.storeId}
                required
              />
              <SelectField
                label="التصنيف"
                placeholder={productForm.storeId ? 'اختر التصنيف' : 'اختر المتجر أولًا'}
                value={productForm.categoryId}
                onChange={(e) => updateField('categoryId', e.target.value)}
                options={formCategoryOptions}
                error={formErrors.categoryId || (noCategories ? 'لا توجد تصنيفات لهذا المتجر بعد' : undefined)}
                disabled={!productForm.storeId || noCategories}
                required
              />
              <SelectField
                label="الحالة"
                value={productForm.status}
                onChange={(e) => updateField('status', e.target.value)}
                options={STATUS_OPTIONS}
                error={formErrors.status}
                required
              />
              <InputField
                label="السعر"
                type="number"
                min="0"
                step="0.01"
                placeholder="أدخل سعر المنتج"
                value={productForm.price}
                onChange={(e) => updateField('price', e.target.value)}
                error={formErrors.price}
                required
              />
              <InputField
                label="الكمية"
                type="number"
                min="0"
                step="1"
                placeholder="أدخل كمية المنتج"
                value={productForm.quantity}
                onChange={(e) => updateField('quantity', e.target.value)}
                error={formErrors.quantity}
                required
              />
              {!isEditMode ? (
                <label className={styles.imageUploadField}>
                  <span>{english ? 'Product images (up to 5)' : 'صور المنتج (حتى ٥ صور)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    aria-label={english ? 'Product images' : 'صور المنتج'}
                    onChange={(event) => {
                      const files = Array.from(event.currentTarget.files || []);
                      event.currentTarget.value = '';
                      if (files.length > 5 || files.some((file) => file.size > 5 * 1024 * 1024)) {
                        setSelectedImages([]);
                        setFormErrors((current) => ({ ...current, images: english ? 'Choose up to five images, 5 MB each.' : 'اختر خمس صور كحد أقصى، وبحجم ٥ ميغابايت للصورة.' }));
                        return;
                      }
                      setFormErrors((current) => ({ ...current, images: undefined }));
                      setSelectedImages(files);
                    }}
                  />
                  <span className={styles.imageUploadHint}>
                    {selectedImages.length
                      ? (english ? `${selectedImages.length} images selected` : `تم اختيار ${toArabicNum(selectedImages.length)} صور`)
                      : (english ? 'JPG, PNG, or WebP, up to 5 MB each' : 'JPG أو PNG أو WebP، حتى ٥ ميغابايت للصورة')}
                  </span>
                  {formErrors.images ? <span className={styles.imageUploadError} role="alert">{formErrors.images}</span> : null}
                </label>
              ) : null}
            </div>

            {isEditMode ? <ProductGalleryEditor productId={editingProduct.id} api={productImagesApi} icons={PRODUCT_GALLERY_ICONS} /> : null}

            {/* Action Buttons */}
            <div className={styles.formActions}>
              <Button
                variant="ghost"
                onClick={handleCancelAddProduct}
                disabled={isSubmittingProduct}
              >
                إلغاء
              </Button>
              <Button
                type="submit"
                loading={isSubmittingProduct}
                disabled={isSubmittingProduct}
              >
                {submitLabel}
              </Button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className={`${styles.page} page-enter`}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <div className={styles.headerTitleBlock}>
          <div className={styles.headerIcon}>
            <Package size={32} strokeWidth={2} />
          </div>
          <div>
            <h1 className={styles.pageTitle}>إدارة المنتجات</h1>
            <p className={styles.pageSubtitle}>عرض وتتبع كل المنتجات عبر جميع المتاجر</p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.viewToggle}>
            <button
              className={viewMode === 'table' ? styles.activeView : ''}
              onClick={() => setViewMode('table')}
              aria-label="عرض الجدول"
            >
              <Package size={18} />
            </button>
            <button
              className={viewMode === 'grid' ? styles.activeView : ''}
              onClick={() => setViewMode('grid')}
              aria-label="عرض الشبكة"
            >
              <Star size={18} />
            </button>
          </div>
          <button
            className={styles.addBtn}
            onClick={handleAddProductClick}
            disabled={Boolean(loadError) || isLoading}
          >
            إضافة منتج
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={[
          {
            type: 'search',
            placeholder: 'بحث عن منتج...',
            value: search,
            onChange: (v) => { setSearch(v); setPage(1); },
          },
          {
            type: 'select',
            label: 'المتجر',
            placeholder: 'الكل',
            value: storeFilter,
            onChange: (v) => { setStore(v); setPage(1); },
            options: storeOptions,
          },
          {
            type: 'select',
            label: 'التصنيف',
            placeholder: 'الكل',
            value: categoryFilter,
            onChange: (v) => { setCategory(v); setPage(1); },
            options: categoryFilterOptions,
          },
          {
            type: 'select',
            label: 'الحالة',
            placeholder: 'الكل',
            value: statusFilter,
            onChange: (v) => { setStatus(v); setPage(1); },
            options: STATUS_OPTIONS,
          },
          {
            type: 'select',
            label: 'السعر',
            placeholder: 'الكل',
            value: priceFilter,
            onChange: (v) => { setPrice(v); setPage(1); },
            options: [
              { value: 'lt100',    label: 'أقل من ١٠٠ $' },
              { value: '100-500',  label: '١٠٠ - ٥٠٠ $' },
              { value: '500-1000', label: '٥٠٠ - ١٠٠٠ $' },
              { value: 'gt1000',   label: 'أكثر من ١٠٠٠ $' },
            ],
          },
        ]}
        onReset={resetFilters}
        activeCount={[search, storeFilter, categoryFilter, statusFilter, priceFilter].filter(Boolean).length}
      />

      {/* Table / Grid */}
      <div className={styles.tableCard}>
        {loadError ? (
          <div role="alert">
            <EmptyState
              icon={AlertTriangle}
              title="تعذّر تحميل المنتجات"
              description={describeApiError(loadError)}
              actionLabel="إعادة المحاولة"
              onAction={reload}
            />
          </div>
        ) : viewMode === 'table' ? (
          <DataTable
            headers={headers}
            rows={pagedRows}
            selectable
            selected={selectedIds}
            onSelectChange={setSelectedIds}
            loading={isLoading}
            emptyState={
              products.length === 0 ? (
                <EmptyState
                  icon={Package}
                  title="لا توجد منتجات بعد"
                  description="أضف أول منتج ليظهر هنا."
                  actionLabel="إضافة منتج"
                  onAction={handleAddProductClick}
                />
              ) : undefined
            }
            pagination={{
              page,
              pageSize,
              total: filtered.length,
              onPageChange: (p) => setPage(p),
              onPageSizeChange: (s) => { setPageSize(s); setPage(1); },
            }}
          />
        ) : pagedRows.length === 0 ? (
          <EmptyState
            icon={Package}
            title={isLoading ? 'جارٍ تحميل المنتجات' : 'لا توجد بيانات'}
            description={isLoading ? undefined : 'لا توجد نتائج تطابق معايير البحث أو التصفية.'}
          />
        ) : (
          <div className={styles.productGrid}>
            {pagedRows.map((p) => (
              <div key={p.id} className={styles.productCard}>
                <div className={`${styles.cardImage} skeleton-shimmer`}>
                  <Package size={32} strokeWidth={1} />
                  <Badge
                    text={p.status}
                    variant={STATUS_VARIANT[p.statusKey] || 'default'}
                    className={styles.cardBadge}
                  />
                </div>
                <div className={styles.cardContent}>
                  <h3 className={styles.cardName}>{p.name}</h3>
                  <div className={styles.cardMeta}>
                    {categoryBadge(p)}
                    <span className={styles.cardPrice}>{formatCurrency(p.price)}</span>
                  </div>
                  <div className={styles.cardFooter}>
                    <span className={styles.cardStock}>
                      المخزون: <span className={p.stock < 5 ? styles.lowStock : ''}>{toArabicNum(p.stock)}</span>
                    </span>
                    {renderStars(p.rating)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* View Product Modal */}
      <Modal
        isOpen={viewOpen}
        onClose={() => setViewOpen(false)}
        title={`عرض المنتج: ${viewProduct?.name}`}
        size="sm"
      >
        <div className={styles.viewProductContent}>
          <div className={styles.viewField}>
            <label>اسم المنتج</label>
            <p>{viewProduct?.name}</p>
          </div>
          <div className={styles.viewField}>
            <label>المتجر</label>
            <p>{viewProduct?.store}</p>
          </div>
          <div className={styles.viewField}>
            <label>التصنيف</label>
            <p>{categoryBadge(viewProduct)}</p>
          </div>
          <div className={styles.viewField}>
            <label>السعر</label>
            <p>{formatCurrency(viewProduct?.price)}</p>
          </div>
          <div className={styles.viewField}>
            <label>المخزون</label>
            <p>{toArabicNum(viewProduct?.stock)}</p>
          </div>
          <div className={styles.viewField}>
            <label>التقييم</label>
            <p>{toArabicNum(viewProduct?.rating?.toFixed(1))}</p>
          </div>
          <div className={styles.viewField}>
            <label>الحالة</label>
            <p>
              <Badge text={viewProduct?.status} variant={STATUS_VARIANT[viewProduct?.statusKey] || 'default'} />
            </p>
          </div>
        </div>
      </Modal>

      {/* Confirm Delete */}
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => { if (!isDeleting) setConfirmOpen(false); }}
        onConfirm={handleDelete}
        title="تأكيد الحذف"
        message={`هل أنت متأكد من حذف المنتج "${targetProduct?.name}"؟ لا يمكن التراجع عن هذا الإجراء.`}
        confirmLabel="حذف"
        danger
        loading={isDeleting}
      />
    </div>
  );
}
