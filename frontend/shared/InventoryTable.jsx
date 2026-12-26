// #86 BranchInventoryPrototype at 24c50983. Each page supplies physical stock
// for its own scope and the last column (restock selection or warehouse grant).
import { useState } from 'react';
import { Package, Search } from 'lucide-react';
import StockSearch from './StockSearch.jsx';
import StockLoadState from './StockLoadState.jsx';
import StockRequested from './StockRequested.jsx';
import { productCode } from './productCode.mjs';
import { LOW_STOCK, stockLevel } from './stockLevel.mjs';
import look from './tabLook.module.css';
import table from './ui/table.module.css';
import styles from './inventoryTable.module.css';

export function ProductImage({ product, imageFor }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = imageFor(product.image);
  return src && failedSrc !== src
    ? <img className={table.photo} src={src} alt={product.name} width={40} height={40} loading="lazy" onError={() => setFailedSrc(src)} />
    : <span className={table.photo} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

const VARIANTS = { empty: 'danger', low: 'warning' };

/**
 * @param {{ listed: Array, counts: object }} list — from `inventoryList`; the opened product steps through the same rows
 * @param openId the product that is open beside the list
 * @param requested what was asked for and has not come yet, from `openRestocks`
 */
export default function InventoryTable({
  list: { listed, counts }, openId = null, requested, site, english, loaded, error, onRetry, onDetails, actionColumn, children, filters, onFilterChange,
  imageFor, toLatinNum, components: { DataTable, Badge, Button },
}) {
  // Read from the address by `inventoryFilters`.
  const { q: search, status: filter } = filters;
  const setSearch = (q) => onFilterChange({ q });
  const setFilter = (status) => onFilterChange({ status: status === 'all' ? undefined : status });
  const lang = english ? 'en' : 'ar';
  const label = english
    ? {
        indicators: 'Inventory indicators', all: site ? 'Site Products' : 'All Products', low: 'Low Stock', empty: 'Out of Stock',
        out: 'Out of stock', lowBadge: 'Low stock', inStock: 'In stock',
        levels: 'Product stock levels', heading: site ? <><bdi>{site}</bdi> Stock</> : 'Warehouse & Branch Stock',
        hint: site ? `Low at ${LOW_STOCK} pieces or fewer. Select products then click Review & Send Restock.` : `Pieces of all places together. Low at ${LOW_STOCK} or fewer.`,
        search: 'Search stock items', placeholder: 'Search by name or code…', clear: 'Clear search', showAll: 'Show all products',
        noMatch: 'No products match your search', noEmpty: 'No out-of-stock products', noLow: 'No low-stock products', noProducts: 'No products available',
        product: 'Product', balance: 'Physical Stock', status: 'Status',
      }
    : {
        indicators: 'مؤشرات المخزون', all: site ? 'منتجات الموقع' : 'كل المنتجات', low: 'مخزون منخفض', empty: 'نافد المخزون',
        out: 'نافد', lowBadge: 'منخفض', inStock: 'متوفر',
        levels: 'أرصدة المنتجات', heading: site ? <>أرصدة <bdi>{site}</bdi></> : 'أرصدة المستودع والفروع',
        hint: site ? `تنبيه عند ${LOW_STOCK} قطع أو أقل. حدّد المنتجات المطلوبة ثم اضغط «مراجعة وإرسال طلب التعبئة».` : `مجموع القطع في كل المواقع. تنبيه عند ${LOW_STOCK} قطع أو أقل.`,
        search: 'بحث في أرصدة المنتجات', placeholder: 'بحث بالاسم أو الكود…', clear: 'مسح البحث', showAll: 'عرض كل المنتجات',
        noMatch: 'لا توجد منتجات مطابقة للبحث', noEmpty: 'لا توجد منتجات نافدة المخزون', noLow: 'لا توجد منتجات منخفضة المخزون', noProducts: 'لا توجد منتجات متوفرة',
        product: 'المنتج', balance: 'الرصيد الفعلي', status: 'الحالة',
      };

  const typed = search.trim();
  const words = { empty: label.out, low: label.lowBadge, ok: label.inStock };
  const stockBadge = (stock) => {
    const level = stockLevel(stock);
    return VARIANTS[level] ? <Badge text={words[level]} variant={VARIANTS[level]} /> : <span className={styles.plain}>{words[level]}</span>;
  };

  // The admin's table is of every shop, so the shop that asked is named.
  const requestedLine = (product) => <StockRequested requests={requested?.get(product.id)} english={english} named={!site} />;

  return (
    <>
      <StockLoadState loaded={loaded} error={error} onRetry={onRetry} english={english} />
      {children}

      <section className={styles.panel} aria-label={label.levels}>
        <h2 className="visually-hidden">{label.heading}</h2>
        <div className={styles.tableHeading}>
          <StockSearch value={search} onChange={setSearch} label={label.search} placeholder={label.placeholder} clearLabel={label.clear} />
          <div className={styles.filters} role="group" aria-label={label.indicators}>
            {[
              ['all', label.all, counts.all],
              ['low', label.low, counts.low],
              ['empty', label.empty, counts.empty],
            ].map(([key, title, value]) => (
              <button key={key} type="button" className={look.chip} aria-label={loaded ? `${title} ${toLatinNum(value)}` : title} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {title} <span className={look.chipCount}>{loaded ? toLatinNum(value) : '—'}</span>
              </button>
            ))}
          </div>
          <p>{label.hint}</p>
        </div>

        {loaded ? (
          <div className={styles.stockTable}>
            <DataTable
              lang={lang}
              rows={listed}
              selected={openId ? [openId] : undefined}
              emptyState={(
                <div className={styles.empty}>
                  {typed ? <Search size={28} aria-hidden="true" /> : <Package size={28} aria-hidden="true" />}
                  <strong>{typed ? label.noMatch : filter === 'empty' ? label.noEmpty : filter === 'low' ? label.noLow : label.noProducts}</strong>
                  {typed
                    ? <Button size="sm" variant="outline" onClick={() => setSearch('')}>{label.clear}</Button>
                    : filter !== 'all' ? <Button size="sm" variant="outline" onClick={() => setFilter('all')}>{label.showAll}</Button> : null}
                </div>
              )}
              headers={[
                { key: 'name', label: label.product, render: (_, product) => (
                  <div className={styles.productCell}>
                    <ProductImage product={product} imageFor={imageFor} />
                    <div>
                      <button type="button" className={styles.productName} data-product={product.id} onClick={() => onDetails(product)}><strong><bdi>{product.name}</bdi></strong><small><bdi dir="ltr">{productCode(product.id)}</bdi></small></button>
                      <span className={styles.mobileStatus}>{stockBadge(product.stock)}{requestedLine(product)}</span>
                    </div>
                  </div>
                ) },
                { key: 'stock', label: label.balance, end: true, render: (stock) => <strong className={`${styles.balance} ${styles.figure}`} data-level={stockLevel(stock)}>{toLatinNum(stock)}</strong> },
                { key: 'status', label: label.status, render: (_, product) => <>{stockBadge(product.stock)}{requestedLine(product)}</> },
                { edge: true, ...actionColumn },
              ]}
            />
          </div>
        ) : null}
      </section>
    </>
  );
}
