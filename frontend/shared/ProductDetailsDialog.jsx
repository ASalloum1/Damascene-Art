// A product beside its list (#404), over the parts of the R-IMG Hub (e13c4f18): the shared catalog and stock tables
// open the same panel, and the #98 gallery shows its photos.
import { useCallback, useEffect, useRef } from 'react';
import { Package } from 'lucide-react';
import { countWords } from './countWords.mjs';
import { productCategoryNames } from './displayCategoryName.mjs';
import { productCode } from './productCode.mjs';
import { moneyText } from './productRequestLabels.js';
import { cardState } from './productFilters.mjs';
import { stockLevel } from './stockLevel.mjs';
import ProductGalleryViewer from './ProductGalleryViewer.jsx';
import ProductState from './ProductState.jsx';
import RecordNav from './ui/RecordNav.jsx';
import StockRequested from './StockRequested.jsx';
import useNeighbours from './useNeighbours.js';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import table from './ui/table.module.css';
import catalog from './productCatalog.module.css';
import styles from './ProductDetailsDialog.module.css';

/**
 * @param product `{ id, name, details, price, stock, max_quantity_per_order, category }`; category is its Arabic name
 *   (beside `category_english_name`) or `{ name, name_en }`
 * @param list the rows the product was opened from, in their order; ‹ and › step through them
 * @param onSelect opens another product of the list
 * @param stockLabel what `product.stock` counts for this role
 * @param rows the same by place, as far as the role may see it; none for a role with one place. `{ id, name, note?, quantity,
 *   online? }`: `online` is the switch of that place `{ name, checked, disabled, disabledText, busy, onChange }`, or 'always' for the online store's own stock
 * @param productSwitch the product-wide online switch, in the head of the stock
 * @param requested the open requests for more of it, from `openRestocks`
 * @param images optional saved gallery rows (`{ id, image_url, is_primary, source, sort_order }`);
 *   shown with the approved #98 details gallery, primary first, falling back to `imageSrc`
 */
export default function ProductDetailsDialog(props) {
  const { Modal, product, list, onSelect, imageSrc, images = null, english, stockLabel, stockTitle, rows = [], requested, productSwitch = null, actions, onClose } = props;
  const lang = english ? 'en' : 'ar';
  const { categoryName, categoryNameEn } = productCategoryNames(product);
  const category = english ? categoryNameEn : categoryName;
  const description = (english && product.details_en) || product.details;
  const place = useNeighbours(list, product.id);
  const online = rows.some((row) => row.online);
  const pieces = (count) => countWords('piece', count, lang);
  // The switch of the whole product alone sells nothing: a place that has pieces must sell online too.
  const stocked = rows.filter((row) => row.quantity > 0);
  const soldNowhere = online && product.onlineVisible !== false && stocked.length > 0
    && stocked.every((row) => row.online && row.online !== 'always' && !row.online.checked);

  // The row of the product that is open now, found when it is asked for: the list may have been drawn again since.
  const shown = useRef(product.id);
  const row = useCallback(() => document.querySelector(`[data-product="${shown.current}"]`), []);
  useEffect(() => {
    shown.current = product.id;
    row()?.scrollIntoView({ block: 'nearest' });
  }, [product.id, row]);

  return (
    <Modal
      isOpen
      variant="sheet"
      onClose={onClose}
      finalFocus={() => row() ?? true}
      lang={lang}
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={english ? 'Close' : 'إغلاق'}
      title={<bdi>{product.name}</bdi>}
      subtitle={<><bdi dir="ltr">{productCode(product.id)}</bdi> · {category ? <bdi>{category}</bdi> : (english ? 'Uncategorized' : 'غير مصنف')}</>}
      headerEnd={(
        <RecordNav place={place} total={list.length} onSelect={onSelect}
          previous={english ? 'Previous product' : 'المنتج السابق'} next={english ? 'Next product' : 'المنتج التالي'} />
      )}
      footer={actions}
    >
      <div className={styles.lead}>
        <div className={styles.photo} data-approved-theme="">
          <ProductGalleryViewer
            key={product.id}
            images={images}
            fallbackImage={imageSrc}
            productName={product.name}
            english={english}
            placeholder={<span className={styles.noPhoto} role="img" aria-label={product.name}><Package size={48} aria-hidden="true" /></span>}
          />
        </div>
        <dl className={styles.facts}>
          <div>
            <dt>{english ? 'Base Price' : 'السعر الأساسي'}</dt>
            <dd className={styles.price}><bdi dir="ltr">{moneyText(product.price)}</bdi></dd>
          </div>
          <div>
            <dt>{stockLabel}</dt>
            <dd>
              <span className={catalog.figure} data-level={stockLevel(product.stock)}>{pieces(product.stock)}</span>
              <StockRequested requests={requested} english={english} named={online} />
            </dd>
          </div>
          <div>
            <dt>{english ? 'Status' : 'الحالة'}</dt>
            <dd><ProductState state={cardState(product, product.stock)} english={english} /></dd>
          </div>
          {product.max_quantity_per_order ? (
            <div>
              <dt>{english ? 'Max quantity per order' : 'أقصى كمية بالطلب'}</dt>
              <dd>{pieces(product.max_quantity_per_order)}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <section className={styles.part}>
        <h3>{english ? 'Material & Specifications' : 'المادة والمواصفات'}</h3>
        <p dir={description ? 'auto' : undefined} className={styles.description}>{description || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
      </section>

      {rows.length ? <section className={styles.part}>
        <div className={styles.partHead}>
          <h3>{stockTitle}</h3>
          {productSwitch}
        </div>
        {soldNowhere ? <p className={styles.warning}>{english ? 'No place that has pieces sells them online.' : 'لا موقع لديه قطع يبيعها أونلاين.'}</p> : null}
        <table className={table.table} data-num="2">
          <thead>
            <tr>
              <th scope="col">{english ? 'Location' : 'الموقع'}</th>
              <th scope="col">{english ? 'Stock' : 'المخزون'}</th>
              {online ? <th scope="col">{english ? 'Sold online' : 'البيع أونلاين'}</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((site) => (
              <tr key={site.id}>
                <th scope="row"><bdi>{site.name}</bdi>{site.note ? <small className={styles.note}>{site.note}</small> : null}</th>
                <td className={site.quantity ? undefined : styles.none}>{site.quantity}</td>
                {online ? (
                  <td>
                    {site.online === 'always' ? <span className={styles.none}>{english ? 'Always' : 'دائماً'}</span> : null}
                    {site.online && site.online !== 'always' ? <VisibilitySwitch english={english} states="sells" {...site.online} /> : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </section> : null}
    </Modal>
  );
}
