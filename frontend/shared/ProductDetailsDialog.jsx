// R-IMG Hub (e13c4f18), shared by inventory and catalog.
import { useLayoutEffect, useRef, useState } from 'react';
import { Package } from 'lucide-react';
import { productCode } from './productCode.mjs';
import { moneyText, qtyText } from './productRequestLabels.js';
import ProductGalleryViewer from './ProductGalleryViewer.jsx';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import catalog from './productCatalog.module.css';
import styles from './ProductDetailsDialog.module.css';

function StoreGrid({ children }) {
  const grid = useRef(null);
  useLayoutEffect(() => {
    const list = grid.current;
    const container = list.parentElement;
    // At max-content width, equal fractional tracks all take the widest switch's width.
    const observer = new ResizeObserver(() => {
      if (!list.firstElementChild) return;
      const gap = parseFloat(getComputedStyle(list).columnGap);
      const width = list.firstElementChild.offsetWidth;
      const count = Math.floor((container.clientWidth + gap) / (width + gap));
      list.style.setProperty('--columns', Math.max(1, Math.min(count, list.childElementCount)));
    });
    observer.observe(container);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return <div className={styles.storeGrid} ref={grid}>{children}</div>;
}

function Photo({ src, alt }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt={alt} onError={() => setFailed(true)} />
    : <span className={styles.noPhoto} role="img" aria-label={alt}><Package size={48} aria-hidden="true" /></span>;
}

/**
 * @param product `{ id, name, details, price, category }`; category is a name or `{ name }`
 * @param rows stock the signed-in role may see, `{ id, name, quantity }`; null while loading
 * @param visibility per-store online switches `{ id, label, name, checked, disabled, disabledText, onChange }[]`, or null
 * @param productSwitch the product-wide online switch, shown at the end of the actions row
 * @param images optional saved gallery rows (`{ id, image_url, is_primary, source, sort_order }`);
 *   shown with the approved #98 details gallery, primary first, falling back to `imageSrc`
 * @param approvedScene optional legacy approved marketing-scene URL shown as a scene thumbnail
 */
export default function ProductDetailsDialog(props) {
  const { Modal, Badge, product, imageSrc, images = null, approvedScene = '', english, stockTitle, rows, rowsError, size = 'lg', visibility = null, productSwitch = null, actions, onClose } = props;
  const category = product.category?.name ?? product.category;
  const { codePlacement } = props;
  const code = <span className={styles.productCode}><bdi dir="ltr">{productCode(product.id)}</bdi></span>;
  const name = <bdi>{product.name}</bdi>;
  const title = codePlacement === 'header' ? <span className={styles.headerName}>{name}{code}</span> : name;
  const switches = visibility?.map((item) => <VisibilitySwitch key={item.id} english={english} {...item} label={<bdi>{item.label}</bdi>} />);

  return (
    <Modal isOpen onClose={onClose} title={title} size={size} variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}>
      <div className={styles.detail} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
        <div className={styles.detailPhoto} data-expanded={codePlacement ? '' : undefined}>
          <ProductGalleryViewer
            key={product.id}
            images={images}
            fallbackImage={imageSrc}
            approvedScene={approvedScene}
            productName={product.name}
            english={english}
            placeholder={<Photo src="" alt={product.name} />}
          />
          {!codePlacement && code}
        </div>
        <div className={styles.detailInfo}>
          <Badge text={category ? <bdi>{category}</bdi> : (english ? 'Uncategorized' : 'غير مصنف')} variant="gold" />
          {codePlacement === 'details' && code}
          <p dir={product.details ? 'auto' : undefined} className={styles.detailDescription}>{product.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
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
                    <dt><bdi>{row.name}</bdi></dt>
                    <dd>{qtyText(row.quantity, english)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
          {visibility && (
            <section className={styles.detailPublication}>
              <h3>{english ? 'Online Visibility by Store' : 'ظهور المنتج أونلاين حسب المتجر'}</h3>
              {codePlacement ? <StoreGrid>{switches}</StoreGrid> : <div className={catalog.visibilityList}>{switches}</div>}
            </section>
          )}
        </div>
      </div>
      {actions || productSwitch ? (
        <div className={styles.detailActions}>
          {actions}
          {productSwitch ? <div className={catalog.detailGlobalVisibility}>{productSwitch}</div> : null}
        </div>
      ) : null}
    </Modal>
  );
}
