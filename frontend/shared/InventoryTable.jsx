// The stock of a site, or of every place beside each other (#86, #404). Each page supplies the stock of its own scope
// and its own actions; what runs out first stands on top.
import { useState } from 'react';
import { Package, Search } from 'lucide-react';
import Hint from './ui/Hint.jsx';
import StockSearch from './StockSearch.jsx';
import StockLoadState from './StockLoadState.jsx';
import StockRequested from './StockRequested.jsx';
import { countWords } from './countWords.mjs';
import { productCode } from './productCode.mjs';
import { LOW_STOCK, stockLevel, stockMark } from './stockLevel.mjs';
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

// Red asks somebody to act: an empty place that nobody waits for is a quiet word.
const VARIANTS = { waited: 'danger', low: 'warning' };

/**
 * @param {{ listed: Array, counts: object }} list — from `inventoryList` or `placeList`; the opened product steps through the same rows
 * @param {Array} [stockColumns] — the columns of numbers, where the page has more than the one balance
 * @param {(product) => string} [levelOf] — how a product stands, where its one balance does not say it
 * @param {(level, product) => string|null} [levelText] — more words for a level than «نافد» and «منخفض»
 * @param {React.ReactNode} [tools] — a filter of the page's own, beside the search
 * @param {Array} actionColumns — what the page can do with a row
 * @param openId the product that is open beside the list
 * @param {(product) => boolean} [waited] — whether somebody waits for the product here, from `waitedFor`
 * @param requested what was asked for and has not come yet, from `openRestocks`
 * @param {(product) => Array} [comingTo] — the transfers that bring more of it to this site, from `comingTransfers`
 */
export default function InventoryTable({
  list: { listed, counts }, openId = null, waited, requested, comingTo, site, english, loaded, error, onRetry, onDetails, stockColumns, levelOf = (product) => stockLevel(product.stock), levelText, tools, actionColumns, children, filters, onFilterChange,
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
        hint: site ? `Low at ${LOW_STOCK} pieces or fewer. Select products, then review the refill request and send it.` : `Each place is judged by itself: low at ${LOW_STOCK} pieces or fewer.`,
        search: 'Search stock items', placeholder: 'Search by name or code…', clear: 'Clear search', showAll: 'Show all products',
        noMatch: 'No products match your search', noEmpty: 'No out-of-stock products', noLow: 'No low-stock products', noProducts: site ? 'No products at this site yet' : 'No products yet',
        product: 'Product', balance: 'Physical Stock', status: 'Status',
      }
    : {
        indicators: 'مؤشرات المخزون', all: site ? 'منتجات الموقع' : 'كل المنتجات', low: 'مخزون منخفض', empty: 'نافد المخزون',
        out: 'نافد', lowBadge: 'منخفض', inStock: 'متوفر',
        levels: 'أرصدة المنتجات', heading: site ? <>أرصدة <bdi>{site}</bdi></> : 'أرصدة المستودع والفروع',
        hint: site ? `المنخفض ${LOW_STOCK} قطع أو أقل. حدّد المنتجات المطلوبة ثم راجع طلب التعبئة وأرسله.` : `كل موقع يُحسب وحده: المنخفض ${LOW_STOCK} قطع أو أقل.`,
        search: 'بحث في أرصدة المنتجات', placeholder: 'بحث بالاسم أو الكود…', clear: 'مسح البحث', showAll: 'عرض كل المنتجات',
        noMatch: 'لا توجد منتجات مطابقة للبحث', noEmpty: 'لا توجد منتجات نافدة المخزون', noLow: 'لا توجد منتجات منخفضة المخزون', noProducts: site ? 'لا توجد منتجات في هذا الموقع بعد' : 'لا توجد منتجات بعد',
        product: 'المنتج', balance: 'الرصيد الفعلي', status: 'الحالة',
      };

  const typed = search.trim();
  const words = { empty: label.out, low: label.lowBadge, ok: label.inStock };
  const stockBadge = (product) => {
    const level = levelOf(product);
    const word = levelText?.(level, product) ?? words[level];
    const variant = VARIANTS[level === 'empty' && waited?.(product) ? 'waited' : level];
    return variant ? <Badge text={word} variant={variant} /> : <span className={styles.plain}>{word}</span>;
  };

  // Beside the places of the admin's table a request stands in the place that asked.
  const requestedLine = (product) => (
    <>
      <StockRequested requests={requested?.get(product.id)} english={english} named={!site} />
      {comingTo?.(product).map((transfer) => <small key={transfer.id} className={styles.coming}>{english ? 'Coming: ' : 'قادم: '}{countWords('piece', transfer.quantity, lang)}</small>)}
    </>
  );
  const balance = { key: 'stock', label: label.balance, end: true, render: (stock, product) => <strong className={`${styles.balance} ${styles.figure}`} data-level={stockMark(stock, waited?.(product))}>{toLatinNum(stock)}</strong> };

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
              ['empty', label.empty, counts.empty],
              ['low', label.low, counts.low],
            ].map(([key, title, value]) => (
              <button key={key} type="button" className={look.chip} aria-label={loaded ? `${title} ${toLatinNum(value)}` : title} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {title} <span className={look.chipCount}>{loaded ? toLatinNum(value) : '—'}</span>
              </button>
            ))}
          </div>
          {tools}
          <span className={styles.hint}><Hint label={english ? 'What counts as low' : 'متى يُعدّ المخزون منخفضاً'}>{label.hint}</Hint></span>
        </div>

        {loaded ? (
          <div className={styles.stockTable} data-places={stockColumns ? stockColumns.length : undefined}>
            <DataTable
              lang={lang}
              rows={listed}
              selected={openId ? [openId] : undefined}
              onOpen={onDetails}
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
                      <span className={styles.mobileStatus}>{stockBadge(product)}{stockColumns ? null : requestedLine(product)}</span>
                    </div>
                  </div>
                ) },
                ...(stockColumns ?? [balance]),
                { key: 'status', label: label.status, render: (_, product) => <div className={styles.state}>{stockBadge(product)}{stockColumns ? null : requestedLine(product)}</div> },
                ...actionColumns.map((column) => ({ edge: true, ...column })),
              ]}
            />
          </div>
        ) : null}
      </section>
    </>
  );
}
