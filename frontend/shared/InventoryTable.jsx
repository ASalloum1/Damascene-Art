// #86 BranchInventoryPrototype at 24c50983. Each page supplies physical stock
// for its own scope and the last column (restock selection or warehouse grant).
import { useMemo, useState } from 'react';
import { AlertTriangle, Package, Search, X, XCircle } from 'lucide-react';
import StockLoadState from './StockLoadState.jsx';
import { productCode } from './productCode.mjs';
import styles from './inventoryTable.module.css';

export function ProductImage({ product, imageFor }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = imageFor(product.image);
  return src && failedSrc !== src
    ? <img className={styles.image} src={src} alt={product.name} onError={() => setFailedSrc(src)} />
    : <span className={styles.imagePlaceholder} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

const stockVariant = (stock) => (stock === 0 ? 'danger' : stock <= 3 ? 'warning' : 'success');

export default function InventoryTable({
  products, site, english, loaded, error, onRetry, onDetails, actionColumn, children,
  imageFor, toLatinNum, components: { StatCard, DataTable, Badge, Button },
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const lang = english ? 'en' : 'ar';
  const label = english
    ? {
        indicators: 'Inventory indicators', all: site ? 'Site Products' : 'All Products', low: 'Low Stock', empty: 'Out of Stock',
        out: 'Out of stock', lowBadge: 'Low stock', inStock: 'In stock',
        levels: 'Product stock levels', heading: site ? <><bdi>{site}</bdi> Stock</> : 'Warehouse & Branch Stock',
        hint: site ? 'Alert at 3 units or less. Select products then click Review & Send Restock.' : 'Alert at 3 units or less.',
        search: 'Search stock items', placeholder: 'Search by name or code...', clear: 'Clear search', showAll: 'Show all products',
        noMatch: 'No products match your search', noEmpty: 'No out-of-stock products', noLow: 'No low-stock products', noProducts: 'No products available',
        product: 'Product', balance: 'Physical Stock', status: 'Status',
      }
    : {
        indicators: 'مؤشرات المخزون', all: site ? 'أصناف الموقع' : 'كل الأصناف', low: 'مخزون منخفض', empty: 'نافد المخزون',
        out: 'نافد', lowBadge: 'منخفض', inStock: 'متوفر',
        levels: 'أرصدة الأصناف', heading: site ? <>أرصدة <bdi>{site}</bdi></> : 'أرصدة المستودع والفروع',
        hint: site ? 'تنبيه عند 3 قطع أو أقل. حدّد الأصناف المطلوبة ثم اضغط «مراجعة وإرسال طلب التعبئة».' : 'تنبيه عند 3 قطع أو أقل.',
        search: 'بحث في أرصدة الأصناف', placeholder: 'بحث بالاسم أو الكود...', clear: 'مسح البحث', showAll: 'عرض كل الأصناف',
        noMatch: 'لا توجد أصناف مطابقة للبحث', noEmpty: 'لا توجد أصناف نافدة المخزون', noLow: 'لا توجد أصناف منخفضة المخزون', noProducts: 'لا توجد أصناف متوفرة',
        product: 'الصنف', balance: 'الرصيد الفعلي', status: 'الحالة',
      };

  const rows = useMemo(() => [...products].sort((a, b) => b.id - a.id), [products]);
  const low = rows.filter((product) => product.stock > 0 && product.stock <= 3);
  const empty = rows.filter((product) => product.stock === 0);
  const query = search.trim().toLocaleLowerCase(lang);
  const visible = (filter === 'low' ? low : filter === 'empty' ? empty : rows)
    .filter((product) => !query || `${product.name} ${product.id} QR-${productCode(product.id)} ${product.code ?? ''} ${product.sku ?? ''} ${product.details ?? ''}`
      .toLocaleLowerCase(lang).includes(query));
  const stockBadge = (stock) => (
    <Badge text={stock === 0 ? label.out : stock <= 3 ? label.lowBadge : label.inStock} variant={stockVariant(stock)} />
  );

  return (
    <>
      <div className={styles.metrics} role="group" aria-label={label.indicators}>
        {[
          ['all', label.all, rows.length, Package, 'blue'],
          ['low', label.low, low.length, AlertTriangle, 'orange'],
          ['empty', label.empty, empty.length, XCircle, 'red'],
        ].map(([key, title, value, icon, color]) => (
          <button key={key} type="button" className={styles.metricButton} aria-label={`${title} ${toLatinNum(value)}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            <StatCard icon={icon} label={title} value={toLatinNum(value)} color={color} />
          </button>
        ))}
      </div>

      <StockLoadState loaded={loaded} error={error} onRetry={onRetry} english={english} Button={Button} />
      {children}

      <section className={styles.panel} aria-label={label.levels}>
        <div className={styles.tableHeading}>
          <div>
            <h2>{label.heading}</h2>
            <p>{label.hint}</p>
          </div>
          <div className={styles.searchField}>
            <Search size={15} aria-hidden="true" className={styles.searchIcon} />
            <input type="text" className={`${styles.searchInput} ${search ? styles.searchInputHasValue : ''}`} aria-label={label.search} placeholder={label.placeholder} value={search} onChange={(event) => setSearch(event.target.value)} />
            {search ? <button type="button" aria-label={label.clear} onClick={() => setSearch('')} className={styles.searchClearBtn}><X size={14} aria-hidden="true" /></button> : null}
          </div>
        </div>

        {loaded ? (
          <div className={styles.stockTable}>
            <DataTable
              rows={visible}
              emptyState={(
                <div className={styles.empty}>
                  {query ? <Search size={28} aria-hidden="true" /> : <Package size={28} aria-hidden="true" />}
                  <strong>{query ? label.noMatch : filter === 'empty' ? label.noEmpty : filter === 'low' ? label.noLow : label.noProducts}</strong>
                  {query
                    ? <Button size="sm" variant="outline" onClick={() => setSearch('')}>{label.clear}</Button>
                    : filter !== 'all' ? <Button size="sm" variant="outline" onClick={() => setFilter('all')}>{label.showAll}</Button> : null}
                </div>
              )}
              headers={[
                { key: 'name', label: label.product, render: (_, product) => (
                  <div className={styles.productCell}>
                    <ProductImage product={product} imageFor={imageFor} />
                    <div>
                      <button type="button" className={styles.productName} onClick={() => onDetails(product.id)}><strong><bdi>{product.name}</bdi></strong><small dir="ltr">{productCode(product.id)}</small></button>
                      <span className={styles.mobileStatus}>{stockBadge(product.stock)}</span>
                    </div>
                  </div>
                ) },
                { key: 'stock', label: label.balance, render: (stock) => <strong className={styles.balance}>{toLatinNum(stock)}</strong> },
                { key: 'status', label: label.status, render: (_, product) => stockBadge(product.stock) },
                actionColumn,
              ]}
            />
          </div>
        ) : null}
      </section>
    </>
  );
}
