// "Product Details Modal" from the approved #86 prototype (commit 24c50983), opened from an inventory row's name.
import { useState } from 'react';
import { Package } from 'lucide-react';
import { productCode } from './productCode.mjs';
import { moneyText, qtyText } from './productRequestLabels.js';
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
 */
export default function ProductDetailsDialog({ Modal, Badge, product, imageSrc, english, stockTitle, rows, rowsError, size = 'lg', actions, onClose }) {
  const category = product.category?.name ?? product.category;
  const code = [productCode(product.id), product.qr_code].filter(Boolean).join(' · ');

  return (
    <Modal isOpen onClose={onClose} title={product.name} size={size} variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}>
      <div className={styles.detail} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'} data-approved-dialog-scale="">
        <div className={styles.detailPhoto}>
          <Photo src={imageSrc} alt={product.name} />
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
        </div>
      </div>
      {actions ? <div className={styles.detailActions}>{actions}</div> : null}
    </Modal>
  );
}
