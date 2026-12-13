// Approved #86 "Inventory & Warehouse" view (BranchInventoryPrototype, stores-manager role):
// every catalog card with its physical stock summed over the warehouse, branches and online store.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Package, Pencil, Plus, Search, Truck, X, XCircle } from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { productCode } from '../../../../shared/productCode.mjs';
import { canBeGranted } from '../../../../shared/warehouseGrant.mjs';
import { adminLocationRows } from '../../../../shared/productImpact.mjs';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import '../../../../shared/approvedRestockTheme.css';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import { describeApiError, fetchProducts, fetchStockTransfers, fetchOnlineCatalog, fetchWarehouseAllowances } from '../../api/adminApi.js';
import AdminProductDetails from './AdminProductDetails.jsx';
import { adminCatalogRows, useAdminOnlineVisibility } from './adminOnlineVisibility.js';
import DirectAddStock from './DirectAddStock.jsx';
import GrantBatchModal from './GrantBatchModal.jsx';
import GrantModal from './GrantModal.jsx';
import { toLatinNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
// Same approved stylesheet as the branch and online inventory, so the three stay identical.
import styles from '../../../../shared/inventoryTable.module.css';

function ProductImage({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return src && !failed
    ? <img className={styles.image} src={src} alt={product.name} onError={() => setFailed(true)} />
    : <span className={styles.imagePlaceholder} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

const stockVariant = (stock) => (stock === 0 ? 'danger' : stock <= 3 ? 'warning' : 'success');

export default function WarehouseInventory({ onProductAction, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const lang = english ? 'en' : 'ar';
  const [products, setProducts] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [allowances, setAllowances] = useState(() => new Map());
  const [grantId, setGrantId] = useState(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [stockData, setStockData] = useState(null);
  const [online, setOnline] = useState(null);
  const [addFor, setAddFor] = useState(null);
  const [detailsId, setDetailsId] = useState(null);
  // A notification link (`?product=`) opens that product's details once per navigation (#243).
  const linkedProduct = navigationOptions.productId ? `${navigationOptions.productId}:${navigationOptions.navNonce}` : null;
  const [openedLink, setOpenedLink] = useState(null);
  if (linkedProduct !== openedLink) {
    setOpenedLink(linkedProduct);
    if (linkedProduct) setDetailsId(navigationOptions.productId);
  }
  // Closing drops the product from the address, so a reload does not reopen it.
  const closeDetails = () => {
    setDetailsId(null);
    if (navigationOptions.productId) onFilterChange?.({ product: undefined, productId: undefined });
  };

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchProducts(options), fetchStockTransfers(options), fetchWarehouseAllowances(options), fetchOnlineCatalog(options)])
      .then(([catalog, stock, grants, online]) => {
        if (controller.signal.aborted) return;
        const totals = new Map();
        for (const balance of stock?.balances ?? []) {
          totals.set(balance.product_id, (totals.get(balance.product_id) ?? 0) + Number(balance.quantity));
        }
        setProducts((catalog?.products ?? []).map((product) => ({ ...product, stock: totals.get(product.id) ?? 0 })));
        setAllowances(new Map((grants?.products ?? []).map((row) => [row.id, row])));
        setStockData(stock);
        setOnline(online);
        setLoadError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('WarehouseInventory: failed to load stock balances', { status: error?.status, message: error?.message });
        setLoadError(error);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);
  const visibility = useAdminOnlineVisibility({ english, reload });
  const detailsProduct = useMemo(() => {
    const product = products?.find((item) => item.id === detailsId);
    return product ? adminCatalogRows([product], stockData, online)[0] : null;
  }, [detailsId, online, products, stockData]);
  // The approved details actions; editing and transfers continue in their own tabs.
  const detailActions = (product) => [
    { label: english ? 'Add Batch' : 'إضافة دفعة', icon: Plus, onClick: () => setAddFor(product) },
    { label: english ? 'Edit Card' : 'تعديل البطاقة', icon: Pencil, onClick: () => onProductAction?.('edit', product.id) },
    { label: english ? 'Transfer Stock' : 'نقل بضاعة', icon: Truck, onClick: () => onProductAction?.('transfer', product.id) },
  ];

  const label = english
    ? {
        indicators: 'Inventory indicators', all: 'All Products', low: 'Low Stock', empty: 'Out of Stock',
        out: 'Out of stock', lowBadge: 'Low stock', inStock: 'In stock',
        levels: 'Product stock levels', heading: 'Warehouse & Branch Stock', hint: 'Alert at 3 units or less.',
        search: 'Search stock items', placeholder: 'Search by name or code...', clear: 'Clear search', showAll: 'Show all products',
        noMatch: 'No products match your search', noEmpty: 'No out-of-stock products', noLow: 'No low-stock products', noProducts: 'No products available',
        product: 'Product', balance: 'Physical Stock', status: 'Status', grant: 'Online grant', editGrant: 'Edit grant', batch: 'Grant to online store',
        loading: 'Loading stock...', error: 'Unable to load stock balances.', retry: 'Try again',
      }
    : {
        indicators: 'مؤشرات المخزون', all: 'كل الأصناف', low: 'مخزون منخفض', empty: 'نافد المخزون',
        out: 'نافد', lowBadge: 'منخفض', inStock: 'متوفر',
        levels: 'أرصدة الأصناف', heading: 'أرصدة المستودع والفروع', hint: 'تنبيه عند 3 قطع أو أقل.',
        search: 'بحث في أرصدة الأصناف', placeholder: 'بحث بالاسم أو الكود...', clear: 'مسح البحث', showAll: 'عرض كل الأصناف',
        noMatch: 'لا توجد أصناف مطابقة للبحث', noEmpty: 'لا توجد أصناف نافدة المخزون', noLow: 'لا توجد أصناف منخفضة المخزون', noProducts: 'لا توجد أصناف متوفرة',
        product: 'الصنف', balance: 'الرصيد الفعلي', status: 'الحالة', grant: 'منحة المتجر الإلكتروني', editGrant: 'تعديل المنحة', batch: 'منح المتجر الإلكتروني',
        loading: 'جارٍ تحميل المخزون...', error: 'تعذّر تحميل أرصدة المخزون.', retry: 'إعادة المحاولة',
      };

  const rows = useMemo(() => products ?? [], [products]);
  const low = rows.filter((product) => product.stock > 0 && product.stock <= 3);
  const empty = rows.filter((product) => product.stock === 0);
  const query = search.trim().toLocaleLowerCase(lang);
  const visible = (filter === 'low' ? low : filter === 'empty' ? empty : rows)
    .filter((product) => !query || `${product.name} ${product.id} QR-${productCode(product.id)} ${product.details ?? ''}`
      .toLocaleLowerCase(lang).includes(query));
  const stockBadge = (stock) => (
    <Badge text={stock === 0 ? label.out : stock <= 3 ? label.lowBadge : label.inStock} variant={stockVariant(stock)} />
  );

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'} data-approved-theme="" data-approved-type-scale="">
      <HubActions>
        <Button variant="outline" disabled={!allowances.size} onClick={() => setBatchOpen(true)}>{label.batch}</Button>
      </HubActions>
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

      {loadError ? (
        <div className={styles.error} role="alert">
          {english ? label.error : describeApiError(loadError, label.error)}
          {' '}
          <Button size="sm" variant="outline" onClick={() => { setLoadError(null); setReloadKey((key) => key + 1); }}>{label.retry}</Button>
        </div>
      ) : null}
      {!products && !loadError ? <p className={styles.loading} role="status">{label.loading}</p> : null}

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

        {products ? (
          <div className={`${styles.stockTable} ${styles.grantTable}`}>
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
                    <ProductImage product={product} />
                    <div>
                      <button type="button" className={styles.productName} onClick={() => setDetailsId(product.id)}><strong>{product.name}</strong><small dir="ltr">{productCode(product.id)}</small></button>
                      <span className={styles.mobileStatus}>{stockBadge(product.stock)}</span>
                    </div>
                  </div>
                ) },
                { key: 'stock', label: label.balance, render: (stock) => <strong className={styles.balance}>{toLatinNum(stock)}</strong> },
                { key: 'status', label: label.status, render: (_, product) => stockBadge(product.stock) },
                // Owner-approved row action, placed like the branch inventory's "Add to Request" column.
                { key: 'grant', label: label.grant, render: (_, product) => {
                  const row = allowances.get(product.id);
                  return (
                    <Button size="sm" variant="outline" disabled={!canBeGranted(row)} aria-label={`${label.editGrant}: ${product.name}`} onClick={() => setGrantId(product.id)}>
                      {label.editGrant}
                    </Button>
                  );
                } },
              ]}
            />
          </div>
        ) : null}
      </section>

      {detailsProduct ? (
        <AdminProductDetails product={detailsProduct} english={english} visibility={visibility} actions={detailActions(detailsProduct)} onClose={closeDetails} />
      ) : null}
      {addFor ? <DirectAddStock key={addFor.id} product={addFor} onClose={() => setAddFor(null)} onAdded={reload} /> : null}
      {batchOpen ? (
        <GrantBatchModal
          allowances={[...allowances.values()]}
          english={english}
          onClose={() => setBatchOpen(false)}
          onSaved={() => setReloadKey((key) => key + 1)}
        />
      ) : null}
      {allowances.has(grantId) ? (
        <GrantModal
          key={grantId}
          allowance={allowances.get(grantId)}
          english={english}
          onClose={() => setGrantId(null)}
          onSaved={({ keepOpen = false, row } = {}) => {
            // The saved row counts at once, so the window reopened before the reload shows it.
            if (row) setAllowances((current) => new Map(current).set(row.id, row));
            if (!keepOpen) setGrantId(null);
            setReloadKey((key) => key + 1);
          }}
        />
      ) : null}
    </div>
  );
}
