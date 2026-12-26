// Approved #86 "Inventory & Warehouse" view (BranchInventoryPrototype, stores-manager role):
// every catalog card with its physical stock summed over the warehouse, branches and online store.
import { useEffect, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import InventoryTable from '../../../../shared/InventoryTable.jsx';
import { inventoryFilters, inventoryList } from '../../../../shared/productFilters.mjs';
import { canBeGranted } from '../../../../shared/warehouseGrant.mjs';
import { HubActions } from '../../../../shared/ProductsHubChrome.jsx';
import '../../../../shared/approvedRestockTheme.css';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { fetchAdminCategories, fetchProducts, fetchStockTransfers, fetchOnlineCatalog, fetchWarehouseAllowances } from '../../api/adminApi.js';
import AdminProductDetails from './AdminProductDetails.jsx';
import { adminCatalogRows, useAdminOnlineVisibility } from './adminOnlineVisibility.js';
import DirectAddStock from './DirectAddStock.jsx';
import EditCardDialog from './EditCardDialog.jsx';
import GrantBatchModal from './GrantBatchModal.jsx';
import GrantModal from './GrantModal.jsx';
import useOpenRestocks from './useOpenRestocks.js';
import { toLatinNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
// Same approved stylesheet as the branch and online inventory, so the three stay identical.
import styles from '../../../../shared/inventoryTable.module.css';

export default function WarehouseInventory({ onTransfer, navigationOptions = {}, onFilterChange }) {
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
  const [categories, setCategories] = useState([]);
  const [addFor, setAddFor] = useState(null);
  const [editing, setEditing] = useState(false); // the opened product's form
  // The address names the opened product, so Back closes it and a notification's link opens it (#243, #404).
  const openId = navigationOptions.productId ?? null;
  const openProduct = (product) => onFilterChange({ product: product.id, productId: undefined });
  const closeProduct = () => onFilterChange({ product: undefined, productId: undefined });
  // What was opened from a product goes with it when Back closes the product.
  const [closedWith, setClosedWith] = useState(openId);
  if (openId !== closedWith) {
    setClosedWith(openId);
    if (!openId) {
      setAddFor(null);
      setEditing(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchProducts(options), fetchStockTransfers(options), fetchWarehouseAllowances(options), fetchOnlineCatalog(options), fetchAdminCategories(options)])
      .then(([catalog, stock, grants, online, categories]) => {
        if (controller.signal.aborted) return;
        const totals = new Map();
        for (const balance of stock?.balances ?? []) {
          totals.set(balance.product_id, (totals.get(balance.product_id) ?? 0) + Number(balance.quantity));
        }
        setProducts((catalog?.products ?? []).map((product) => ({ ...product, stock: totals.get(product.id) ?? 0 })));
        setAllowances(new Map((grants?.products ?? []).map((row) => [row.id, row])));
        setStockData(stock);
        setOnline(online);
        setCategories(categories?.categories ?? []);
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
  const opened = products?.find((item) => item.id === openId);
  const detailsProduct = opened ? adminCatalogRows([opened], stockData, online)[0] : null;
  // The approved details actions. A transfer continues in its own tab.
  const detailActions = (product) => [
    { label: english ? 'Add Stock' : 'إضافة كمية', onClick: () => setAddFor(product) },
    { label: english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره', onClick: () => setEditing(true) },
    { label: english ? 'Transfer Stock' : 'نقل بضاعة', onClick: () => onTransfer(product.id) },
  ];

  const filters = inventoryFilters(navigationOptions);
  const list = inventoryList(products ?? [], filters, lang);
  const requested = useOpenRestocks(reloadKey);
  const label = english
    ? { grant: 'Online grant', editGrant: 'Edit grant', nothing: 'None in the warehouse', batch: 'Grant to online store' }
    : { grant: 'منحة المتجر الإلكتروني', editGrant: 'تعديل المنحة', nothing: 'لا رصيد في المستودع', batch: 'منح المتجر الإلكتروني' };

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'} data-approved-theme="" data-approved-type-scale="">
      <HubActions>
        <Button variant="outline" disabled={!allowances.size} onClick={() => setBatchOpen(true)}>{label.batch}</Button>
      </HubActions>
      <InventoryTable
        list={list} openId={openId} requested={requested} english={english} loaded={Boolean(products)} error={loadError} onRetry={reload}
        components={{ DataTable, Badge, Button }} imageFor={resolveImageUrl}
        toLatinNum={toLatinNum} onDetails={openProduct}
        filters={filters} onFilterChange={onFilterChange}
        actionColumn={{
          key: 'grant', label: label.grant, render: (_, product) => (canBeGranted(allowances.get(product.id)) ? (
            <Button size="sm" variant="outline" aria-label={`${label.editGrant}: ${product.name}`} onClick={() => setGrantId(product.id)}>
              {label.editGrant}
            </Button>
          ) : <small>{label.nothing}</small>),
        }}
      />

      {/* A form opened from the product stands in its place, and closing the form comes back to it. */}
      {detailsProduct && !addFor && !editing ? (
        <AdminProductDetails product={detailsProduct} list={list.listed} onSelect={openProduct} requested={requested?.get(detailsProduct.id)}
          english={english} visibility={visibility} actions={detailActions(detailsProduct)} onClose={closeProduct} />
      ) : null}
      {addFor ? <DirectAddStock key={addFor.id} product={addFor} onClose={() => setAddFor(null)} onAdded={reload} /> : null}
      {detailsProduct && editing ? (
        <EditCardDialog key={detailsProduct.id} product={detailsProduct} categories={categories} english={english} theme={preferences.theme} onClose={() => setEditing(false)} onSaved={reload} />
      ) : null}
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
