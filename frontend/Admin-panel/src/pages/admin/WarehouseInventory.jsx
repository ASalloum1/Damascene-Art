// The admin's stock (#86, #404): every product with what each place holds, what runs out first on top, and a transfer from
// the place that has pieces to the one that needs them.
import { useEffect, useMemo, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { countWords } from '../../../../shared/countWords.mjs';
import InventoryTable from '../../../../shared/InventoryTable.jsx';
import { comingTransfers, restockStateText } from '../../../../shared/openRestock.mjs';
import { canBeSent, neediest, placeLevel, placeList, placeRows } from '../../../../shared/placeStock.mjs';
import { inventoryFilters } from '../../../../shared/productFilters.mjs';
import { stockLevel, stockMark, waitedFor } from '../../../../shared/stockLevel.mjs';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import Peek from '../../../../shared/ui/Peek.jsx';
import SelectField from '../../../../shared/ui/SelectField.jsx';
import { canBeGranted } from '../../../../shared/warehouseGrant.mjs';
import { TabActions } from '../../../../shared/ui/PageTabs.jsx';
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
import NewTransfer from './NewTransfer.jsx';
import useOpenRestocks from './useOpenRestocks.js';
import { toLatinNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
// Same approved stylesheet as the branch and online inventory, so the three stay identical.
import styles from '../../../../shared/inventoryTable.module.css';

// More places than this do not fit beside each other: the total opens into them instead.
const COLUMNS_FIT = 5;

/** A dash where a row has nothing to do, with its reason for a reader and on a rested pointer: the numbers beside it say it already. */
const Nothing = ({ children }) => <span className={styles.nothing} title={children}><span aria-hidden="true">—</span><span className="visually-hidden">{children}</span></span>;

export default function WarehouseInventory({ navigationOptions = {}, onFilterChange }) {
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
  const [transfer, setTransfer] = useState(null); // { productId, toId } of the transfer window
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
      setTransfer(null);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetchProducts(options), fetchStockTransfers(options), fetchWarehouseAllowances(options), fetchOnlineCatalog(options), fetchAdminCategories(options)])
      .then(([catalog, stock, grants, online, categories]) => {
        if (controller.signal.aborted) return;
        setProducts(placeRows(catalog?.products ?? [], stock));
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
  // The approved details actions.
  const detailActions = (product) => [
    { label: english ? 'Add Stock' : 'إضافة كمية', onClick: () => setAddFor(product) },
    { label: english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره', onClick: () => setEditing(true) },
    { label: english ? 'Transfer Stock' : 'نقل بضاعة', onClick: () => setTransfer({ productId: product.id, toId: null }) },
  ];

  const places = products?.[0]?.places ?? [];
  const placeName = (place) => (place.kind === 'warehouse' && !english ? 'المستودع المركزي' : storeDisplayName(place, english));
  const filters = inventoryFilters(navigationOptions, places);
  const list = placeList(products ?? [], filters);
  const requested = useOpenRestocks(reloadKey);
  const coming = useMemo(() => comingTransfers(stockData?.transfers), [stockData]);
  const waits = useMemo(() => waitedFor(stockData?.balances, requested), [stockData, requested]);
  const waited = (product) => product.places.some((place) => !place.quantity && (!filters.location || String(place.id) === filters.location) && waits(product.id, place.id));
  const label = english
    ? { grant: 'Online grant', editGrant: 'Edit grant', nothing: 'None in the warehouse', batch: 'Grant to online store', transfer: 'Transfer', noStock: 'None to send', total: 'Total', allPlaces: 'All places', place: 'Place' }
    : { grant: 'منحة المتجر الإلكتروني', editGrant: 'تعديل المنحة', nothing: 'لا رصيد في المستودع', batch: 'منح المتجر الإلكتروني', transfer: 'نقل', noStock: 'لا رصيد للنقل', total: 'المجموع', allPlaces: 'كل المواقع', place: 'الموقع' };

  // Under a number: what this place already asked for, and what is already moving to it.
  function atPlace(product, place) {
    const here = [
      ...(place.stocked && place.available < place.quantity ? [{
        key: 'available', text: `${english ? 'Available' : 'المتاح'} ${toLatinNum(place.available)}`, full: english ? 'the rest is held for transfers or orders' : 'الباقي محجوز لتحويلات أو طلبات',
      }] : []),
      ...(requested?.get(product.id) ?? []).filter((request) => request.storeId === place.id).map((request) => ({
        key: `request-${request.id}`,
        text: request.quantity === null ? (english ? 'Asked, any quantity' : 'طلب بلا كمية') : `${english ? 'Asked' : 'طلب'} ${toLatinNum(request.quantity)}`,
        full: `${request.number}: ${restockStateText(request.state, english)}`,
      })),
      ...(coming.get(product.id) ?? []).filter((transferred) => transferred.toId === place.id).map((transferred) => ({
        key: `transfer-${transferred.id}`,
        text: `${english ? 'Coming' : 'قادم'} ${toLatinNum(transferred.quantity)}`,
        full: `${transferred.reference}: ${transferred.status === 'in_transit' ? (english ? 'on its way' : 'بالطريق') : (english ? 'waiting for its sender' : 'بانتظار المرسل')}`,
      })),
    ];
    return (
      <>
        <span className={styles.phoneName}><bdi>{placeName(place)}</bdi></span>
        {place.stocked
          ? <strong className={`${styles.balance} ${styles.figure}`} data-level={stockMark(place.quantity, waits(product.id, place.id))}>{toLatinNum(place.quantity)}</strong>
          : <span className={styles.plain} title={english ? 'Not kept here' : 'لا يُحفظ هنا'}>—</span>}
        {here.map((item) => <small key={item.key} className={styles.coming} title={item.full}>{item.text}<span className="visually-hidden">{`، ${item.full}`}</span></small>)}
      </>
    );
  }
  // «نافد في موقعين»: out of stock somewhere is not out of stock everywhere.
  function levelText(level, product) {
    const count = filters.location || !product.stock ? 0 : product.places.filter((place) => place.stocked && stockLevel(place.quantity) === level).length;
    if (!count) return null;
    const where = countWords('location', count, lang, { afterPreposition: true });
    return level === 'empty' ? (english ? `Out in ${where}` : `نافد في ${where}`) : (english ? `Low in ${where}` : `منخفض في ${where}`);
  }
  const total = {
    key: 'stock', label: label.total, end: true, fit: true, render: (stock, product) => (
      <>
        <span className={styles.phoneName}>{label.total}</span>
        {places.length > COLUMNS_FIT
          ? <Peek name={`${product.name}: ${toLatinNum(stock)}`} parts={product.places.map((place) => ({ key: place.id, label: <bdi>{placeName(place)}</bdi>, value: atPlace(product, place) }))}>{toLatinNum(stock)}</Peek>
          : toLatinNum(stock)}
      </>
    ),
  };
  const stockColumns = places.length > COLUMNS_FIT ? [total] : [
    ...places.map((place, index) => ({
      key: `place-${place.id}`, label: <bdi className={styles.placeName}>{placeName(place)}</bdi>, end: true,
      render: (_, product) => atPlace(product, product.places[index]),
    })),
    total,
  ];

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'} data-approved-theme="" data-approved-type-scale="">
      <TabActions>
        <Button variant="outline" disabled={!allowances.size} onClick={() => setBatchOpen(true)}>{label.batch}</Button>
      </TabActions>
      <InventoryTable
        list={list} openId={openId} waited={waited} requested={requested} english={english} loaded={Boolean(products)} error={loadError} onRetry={reload}
        components={{ DataTable, Badge, Button }} imageFor={resolveImageUrl}
        toLatinNum={toLatinNum} onDetails={openProduct}
        filters={filters} onFilterChange={onFilterChange}
        stockColumns={stockColumns} levelOf={(product) => (filters.status === 'low' ? 'low' : placeLevel(product, filters.location))} levelText={levelText}
        tools={places.length ? (
          <div className={styles.placeFilter}>
            <SelectField ariaLabel={label.place} value={filters.location} placeholder={label.allPlaces} onChange={(event) => onFilterChange({ location: event.target.value || undefined })}
              options={places.map((place) => ({ value: String(place.id), label: `\u2068${placeName(place)}\u2069` }))} />
          </div>
        ) : null}
        actionColumns={[
          {
            key: 'transfer', label: label.transfer, fit: true, render: (_, product) => {
              const toId = neediest(product, filters.location);
              const wanted = placeLevel(product, filters.location) !== 'ok';
              return canBeSent(product, toId)
                ? <Button size="sm" variant={wanted ? 'outline' : 'ghost'} aria-label={`${label.transfer}: ${product.name}`} onClick={() => setTransfer({ productId: product.id, toId })}>{label.transfer}</Button>
                : <Nothing>{label.noStock}</Nothing>;
            },
          },
          {
            key: 'grant', label: label.grant, render: (_, product) => (canBeGranted(allowances.get(product.id)) ? (
              <Button size="sm" variant="ghost" aria-label={`${label.editGrant}: ${product.name}`} onClick={() => setGrantId(product.id)}>
                {label.editGrant}
              </Button>
            ) : <Nothing>{label.nothing}</Nothing>),
          },
        ]}
      />

      {/* A form opened from the product stands in its place, and closing the form comes back to it. */}
      {detailsProduct && !addFor && !editing && !transfer ? (
        <AdminProductDetails product={detailsProduct} list={list.listed} onSelect={openProduct} requested={requested?.get(detailsProduct.id)}
          english={english} visibility={visibility} actions={detailActions(detailsProduct)} onClose={closeProduct} />
      ) : null}
      {transfer ? <NewTransfer key={transfer.productId} stock={stockData} {...transfer} english={english} onClose={() => setTransfer(null)} onCreated={reload} /> : null}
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
