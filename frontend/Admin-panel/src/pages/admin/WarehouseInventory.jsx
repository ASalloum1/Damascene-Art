// Approved #86 "Inventory & Warehouse" view (BranchInventoryPrototype, stores-manager role):
// every catalog card with its physical stock summed over the warehouse, branches and online store.
import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Truck } from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import InventoryTable from '../../../../shared/InventoryTable.jsx';
import { canBeGranted } from '../../../../shared/warehouseGrant.mjs';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import '../../../../shared/approvedRestockTheme.css';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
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

export default function WarehouseInventory({ onProductAction, navigationOptions = {}, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const lang = english ? 'en' : 'ar';
  const [products, setProducts] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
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
    ? { grant: 'Online grant', editGrant: 'Edit grant', batch: 'Grant to online store', loading: 'Loading stock...', error: 'Unable to load stock balances.', retry: 'Try again' }
    : { grant: 'منحة المتجر الإلكتروني', editGrant: 'تعديل المنحة', batch: 'منح المتجر الإلكتروني', loading: 'جارٍ تحميل المخزون...', error: 'تعذّر تحميل أرصدة المخزون.', retry: 'إعادة المحاولة' };

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'} data-approved-theme="" data-approved-type-scale="">
      <HubActions>
        <Button variant="outline" disabled={!allowances.size} onClick={() => setBatchOpen(true)}>{label.batch}</Button>
      </HubActions>
      <InventoryTable
        products={products ?? []} english={english} loaded={Boolean(products)}
        components={{ StatCard, DataTable, Badge, Button }} imageFor={resolveImageUrl}
        toLatinNum={toLatinNum} onDetails={setDetailsId}
        actionColumn={{
          key: 'grant', label: label.grant, render: (_, product) => (
            <Button size="sm" variant="outline" disabled={!canBeGranted(allowances.get(product.id))} aria-label={`${label.editGrant}: ${product.name}`} onClick={() => setGrantId(product.id)}>
              {label.editGrant}
            </Button>
          ),
        }}
      >
        {loadError ? (
          <div className={styles.error} role="alert">
            {english ? label.error : describeApiError(loadError, label.error)}
            {' '}
            <Button size="sm" variant="outline" onClick={() => { setLoadError(null); setReloadKey((key) => key + 1); }}>{label.retry}</Button>
          </div>
        ) : null}
        {!products && !loadError ? <p className={styles.loading} role="status">{label.loading}</p> : null}
      </InventoryTable>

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
