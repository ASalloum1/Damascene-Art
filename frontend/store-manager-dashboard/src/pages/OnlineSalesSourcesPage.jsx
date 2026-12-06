import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Boxes, ImagePlus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import ProductGalleryEditor from '../../../shared/ProductGalleryEditor.jsx';
import * as productImagesApi from '../api/productImagesApi.js';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toArabicNum } from '../utils/formatters.js';
import styles from './OnlineSalesSourcesPage.module.css';

const PRODUCT_GALLERY_ICONS = { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 };

function sourceLabel(source) {
  return source.kind === 'warehouse' ? 'المستودع' : 'فرع';
}

export default function OnlineSalesSourcesPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const { data, error, isLoading, refresh } = useStoreResource('products');
  const [savingKey, setSavingKey] = useState('');
  const [actionError, setActionError] = useState('');
  const [galleryProduct, setGalleryProduct] = useState(null);
  const sources = useMemo(() => data?.sources ?? [], [data?.sources]);
  const products = useMemo(() => data?.products ?? [], [data?.products]);
  const sourceById = useMemo(
    () => new Map(sources.map((source) => [source.store_id, source])),
    [sources],
  );

  async function saveSource(source, enabled) {
    const key = `source-${source.store_id}`;
    setSavingKey(key);
    setActionError('');
    try {
      await request('updateSourceStatus', source.store_id, enabled);
      refresh();
    } catch (saveError) {
      console.error('OnlineSalesSourcesPage.saveSource: source update failed', {
        storeId: source.store_id,
        status: saveError?.status,
        message: saveError?.message,
      });
      setActionError('تعذّر تحديث المصدر. أعد المحاولة.');
    } finally {
      setSavingKey('');
    }
  }

  async function saveSourceOrder(sourceIndex, offset) {
    const orderedIds = sources.map((source) => source.store_id);
    const destinationIndex = sourceIndex + offset;
    if (destinationIndex < 0 || destinationIndex >= orderedIds.length) return;

    [orderedIds[sourceIndex], orderedIds[destinationIndex]] = [
      orderedIds[destinationIndex],
      orderedIds[sourceIndex],
    ];
    setSavingKey('source-order');
    setActionError('');
    try {
      await request('updateSourceOrder', orderedIds);
      refresh();
    } catch (saveError) {
      console.error('OnlineSalesSourcesPage.saveSourceOrder: source ordering failed', {
        status: saveError?.status,
        message: saveError?.message,
      });
      setActionError('تعذّر حفظ ترتيب المصادر. أعد المحاولة.');
    } finally {
      setSavingKey('');
    }
  }

  async function saveProductSource(product, source, visible) {
    const key = `product-${product.id}-${source.store_id}`;
    setSavingKey(key);
    setActionError('');
    try {
      await request('updateProductSource', product.id, source.store_id, visible);
      refresh();
    } catch (saveError) {
      console.error('OnlineSalesSourcesPage.saveProductSource: product source update failed', {
        productId: product.id,
        storeId: source.store_id,
        status: saveError?.status,
        message: saveError?.message,
      });
      setActionError('تعذّر حفظ اختيار المنتج. أعد المحاولة.');
    } finally {
      setSavingKey('');
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>مصادر البيع للأونلاين</h1>
          <p className={styles.pageDescription}>
            فعّل الفروع المتاحة، ثم اختر المنتجات التي يمكن بيعها من كل مصدر.
            إيقاف المصدر يحفظ اختيارات المنتجات.
          </p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={refresh} disabled={isLoading}>
          تحديث
        </Button>
      </header>

      {error ? (
        <div className={styles.error} role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          تعذّر تحميل مصادر المخزون. تحقق من الاتصال ثم حدّث الصفحة.
        </div>
      ) : null}
      {actionError ? <div className={styles.error} role="alert">{actionError}</div> : null}

      <section className={styles.section} aria-labelledby="source-heading">
        <div className={styles.sectionHeader}>
          <h3 id="source-heading">المصادر المتاحة</h3>
          <span>{toArabicNum(sources.length)} مصدر</span>
        </div>
        {isLoading ? (
          <div className={styles.loading} role="status">جاري تحميل المصادر...</div>
        ) : sources.length === 0 ? (
          <EmptyState
            icon={Boxes}
            title="لا توجد مصادر مخزون"
            description="ستظهر الفروع والمستودع هنا بعد تجهيز مواقع المخزون."
          />
        ) : (
          <div className={styles.sourceList}>
            {sources.map((source, index) => (
              <div className={styles.sourceRow} key={source.store_id}>
                <div className={styles.sourceInfo}>
                  <span className={styles.sourceName}>{source.name}</span>
                  <span className={styles.sourceType}>{sourceLabel(source)}</span>
                </div>
                <div className={styles.sourceActions}>
                  <div className={styles.orderControls} aria-label={`ترتيب ${source.name}`}>
                    <button
                      type="button"
                      className={styles.moveButton}
                      disabled={index === 0 || savingKey !== ''}
                      onClick={() => saveSourceOrder(index, -1)}
                      aria-label={`رفع ${source.name} في ترتيب المصادر`}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={styles.moveButton}
                      disabled={index === sources.length - 1 || savingKey !== ''}
                      onClick={() => saveSourceOrder(index, 1)}
                      aria-label={`خفض ${source.name} في ترتيب المصادر`}
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <label className={styles.checkControl}>
                    <input
                      type="checkbox"
                      checked={source.enabled}
                      disabled={savingKey === `source-${source.store_id}` || savingKey === 'source-order'}
                      onChange={(event) => saveSource(source, event.target.checked)}
                      aria-label={`إتاحة ${source.name} للأونلاين`}
                    />
                    <span>متاح للبيع أونلاين</span>
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={styles.section} aria-labelledby="products-heading">
        <div className={styles.sectionHeader}>
          <h3 id="products-heading">اختيارات المنتجات</h3>
          <span>الرصيد المتاح {toArabicNum(products.length)} منتج</span>
        </div>
        {isLoading ? (
          <div className={styles.loading} role="status">جاري تحميل المنتجات...</div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={Boxes}
            title="لا توجد منتجات بعد"
            description="ستظهر المنتجات هنا عند إضافتها إلى الكتالوج."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">المنتج</th>
                  <th scope="col">مخزون الأونلاين</th>
                  <th scope="col">المتاح للبيع</th>
                  <th scope="col">المصادر المختارة</th>
                  <th scope="col">{english ? 'Product gallery' : 'صور المنتج'}</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                    <tr key={product.id}>
                      <th scope="row" className={styles.productName}>{product.name}</th>
                      <td>{toArabicNum(product.own_stock)}</td>
                      <td className={styles.quantity}>{toArabicNum(product.available_quantity)}</td>
                      <td>
                        <div className={styles.productSources}>
                          {(product.sources || []).map((source) => {
                            const globalSource = sourceById.get(source.store_id);
                            if (!globalSource) return null;
                            const detail = source.kind === 'warehouse'
                              ? `منحة ${toArabicNum(source.granted_quantity || 0)}`
                              : `الرصيد ${toArabicNum(source.location_quantity || 0)}`;
                            return (
                              <label className={styles.productSource} key={source.store_id}>
                                <input
                                  type="checkbox"
                                  checked={source.visible}
                                  disabled={savingKey === `product-${product.id}-${source.store_id}`}
                                  onChange={(event) => saveProductSource(product, source, event.target.checked)}
                                  aria-label={`إظهار ${product.name} من ${globalSource.name}`}
                                />
                                <span>{globalSource.name}</span>
                                <small>{detail}</small>
                              </label>
                            );
                          })}
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.galleryButton}
                          aria-haspopup="dialog"
                          aria-pressed={galleryProduct?.id === product.id}
                          onClick={() => setGalleryProduct((current) => current?.id === product.id ? null : product)}
                        >
                          {english ? 'Manage gallery' : 'إدارة الصور'}
                        </button>
                      </td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        isOpen={Boolean(galleryProduct)}
        onClose={() => setGalleryProduct(null)}
        title={galleryProduct
          ? (english ? `Manage product photos: ${galleryProduct.name}` : `إدارة صور المنتج: ${galleryProduct.name}`)
          : ''}
        size="lg"
        footer={(
          <div className={styles.galleryModalFooter}>
            <span>{english ? 'Gallery changes are saved immediately.' : 'تُحفظ تغييرات المعرض فورًا.'}</span>
            <Button variant="ghost" onClick={() => setGalleryProduct(null)}>
              {english ? 'Done' : 'تم'}
            </Button>
          </div>
        )}
      >
        {galleryProduct ? <ProductGalleryEditor productId={galleryProduct.id} api={productImagesApi} icons={PRODUCT_GALLERY_ICONS} /> : null}
      </Modal>
    </div>
  );
}
