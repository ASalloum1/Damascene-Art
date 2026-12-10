// "Product Details Modal" from the approved #86 prototype (commit 24c50983), opened from an inventory row's name.
import { useState } from 'react';
import { Package } from 'lucide-react';
import { productCode } from './productCode.mjs';
import { moneyText, qtyText } from './productRequestLabels.js';
import ProductGalleryViewer from './ProductGalleryViewer.jsx';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import catalog from './productCatalog.module.css';
import styles from './ProductDetailsDialog.module.css';

function Photo({ src, alt }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt={alt} onError={() => setFailed(true)} />
    : <span className={styles.noPhoto} role="img" aria-label={alt}><Package size={48} aria-hidden="true" /></span>;
}

/**
 * @param product `{ id, name, details, price, category, qr_code }`; category is a name or `{ name }`
 * @param rows stock the signed-in role may see, `{ id, name, quantity }`; null while loading
 * @param visibility per-store online switches `{ id, label, name, checked, disabled, disabledText, onChange }[]`, or null
 * @param productSwitch the product-wide online switch, shown at the end of the actions row
 * @param images optional saved gallery rows (`{ id, image_url, is_primary, source, sort_order }`);
 *   shown with the approved #98 details gallery, primary first, falling back to `imageSrc`
 * @param approvedScene optional legacy approved marketing-scene URL shown as a scene thumbnail
 * @param visibilityError why the last online switch change failed, shown in the window above its actions
 */
export default function ProductDetailsDialog({ Modal, Badge, product, imageSrc, images = null, approvedScene = '', english, stockTitle, rows, rowsError, size = 'lg', visibility = null, productSwitch = null, visibilityError = '', actions, onClose }) {
  const category = product.category?.name ?? product.category;
  const code = [productCode(product.id), product.qr_code].filter(Boolean).join(' · ');

  return (
    <Modal isOpen onClose={onClose} title={product.name} size={size} variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}>
      <div className={styles.detail} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
        <div className={styles.detailPhoto}>
          <ProductGalleryViewer
            images={images}
            fallbackImage={imageSrc}
            approvedScene={approvedScene}
            productName={product.name}
            english={english}
            placeholder={<Photo src="" alt={product.name} />}
          />
          <span dir="ltr">{code}</span>
        </div>
        <div className={styles.detailInfo}>
          <Badge text={category || (english ? 'Uncategorized' : 'غير مصنف')} variant="gold" />
          <p className={styles.detailDescription}>{product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
          <div className={styles.detailPrice}>
            <span>{english ? 'Base Price' : 'السعر الأساسي'}</span>
            <strong>{moneyText(product.price, english)}</strong>
          </div>
          <section className={styles.detailStock}>
            <h3>{stockTitle}</h3>
            {rowsError ? <p role="alert">{rowsError}</p> : null}
            {!rows && !rowsError ? <p role="status">{english ? 'Loading stock...' : 'جارٍ تحميل الأرصدة...'}</p> : null}
            {rows ? (
              <dl>
                {rows.map((row) => (
                  <div key={row.id}>
                    <dt>{row.name}</dt>
                    <dd>{qtyText(row.quantity, english)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
          {visibility ? (
            <section className={styles.detailStock}>
              <h3>{english ? 'Online Visibility by Store' : 'ظهور المنتج أونلاين حسب المتجر'}</h3>
              <div className={catalog.storeVisibilityGrid}>
                {visibility.map((item) => <VisibilitySwitch key={item.id} english={english} {...item} />)}
              </div>
            </section>
          ) : null}
        </div>
      </div>
      {visibilityError ? <p className={styles.visibilityError} role="alert">{visibilityError}</p> : null}
      {actions || productSwitch ? (
        <div className={styles.detailActions}>
          {actions}
          {productSwitch ? <div className={catalog.detailGlobalVisibility}>{productSwitch}</div> : null}
        </div>
      ) : null}
    </Modal>
  );
}
