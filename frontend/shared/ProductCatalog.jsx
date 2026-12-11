// Products section of the approved #86 prototype (ProductsManagementIntegrationPrototype, commit 24c50983),
// wired to the store-manager and online-manager product lists. The prototype's role switcher, mock data and
// simulated notices are left out; every control here calls the API through the page's handlers.
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Package, QrCode, RotateCcw } from 'lucide-react';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import { productCode } from './productCode.mjs';
import catalog from './productCatalog.module.css';

const LOW_PRICE = 200;

const money = (value, english) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const amount = Number(value).toLocaleString('en-US');
  return english ? `$${amount}` : `${amount} $`;
};
const pieces = (count, english) => (english ? `${count} pcs` : `${count} قطعة`);

function CatalogImage({ product, className, resolveImage }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImage(product.image);
  return src && !failed
    ? <img className={className} src={src} alt={product.name} onError={() => setFailed(true)} />
    : <span className={className} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

/** `R-IMG` (#98): a card with more than one photo shows how many it has. */
const photoCount = (product) => product.images?.length ?? 0;
const photoLabel = (count, english) => (english ? `${count} photos` : `${count} صور`);

function SiteChips({ product, english }) {
  return (
    <div className={catalog.siteList}>
      {product.locations.map((site) => (
        <span key={site.key}>
          <span>{english ? site.nameEn : site.name}</span>
          <b>{site.quantity}</b>
        </span>
      ))}
    </div>
  );
}

function RowActions({ product, english, qrSelected, onToggleQr, actions, ui, qrClasses }) {
  const name = product.name;
  const { ActionMenu } = ui;
  return (
    <div className={qrClasses?.cluster ?? catalog.rowActions}>
      {onToggleQr ? <button
        type="button"
        className={`${qrClasses.button} ${qrSelected ? qrClasses.active : ''}`}
        aria-pressed={qrSelected}
        disabled={!product.qr_code}
        title={qrSelected
          ? (english ? 'Selected for QR printing (click to remove)' : 'محدّد لطباعة QR (اضغط للإلغاء)')
          : (english ? 'Select for QR label printing' : 'تحديد لطباعة ملصقات QR')}
        aria-label={qrSelected
          ? (english ? `Remove QR label for ${name}` : `إزالة ملصق QR للصنف ${name}`)
          : (english ? `Select QR label for ${name}` : `تحديد ملصق QR للصنف ${name}`)}
        onClick={() => onToggleQr(product)}
      >
        <QrCode size={16} aria-hidden="true" />
      </button> : null}
      <ActionMenu label={english ? 'Options' : 'خيارات'} actions={actions(product)} />
    </div>
  );
}

const stockAt = (product, location) => (location ? product.locations.find((site) => String(site.key) === location)?.quantity ?? 0 : product.stock);

/**
 * @param products rows `{ id, name, details, image, price, categoryName, qr_code, stock, locations, onlineVisible }`
 * @param publication roles that manage online visibility: `{ sources, onToggleStore, onMoveStore, onToggleProduct, busyKey }`
 * @param ui the app's `{ ActionMenu, Badge, DataTable, FilterBar }`; `onToggleQr` with `qrClasses` adds the #129 QR row button
 */
export default function ProductCatalog({ english, products, view, selectedQrIds = [], onToggleQr = null, qrClasses = null, actions, onOpenDetails, publication = null, selectionBar = null, emptyState = null, ui, resolveImage }) {
  const { Badge, DataTable, FilterBar } = ui;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const canPublish = Boolean(publication);
  const lang = english ? 'en' : 'ar';

  const categories = useMemo(() => [...new Set(products.map((product) => product.categoryName).filter(Boolean))].sort(), [products]);
  const sites = useMemo(() => {
    const seen = new Map();
    for (const product of products) for (const site of product.locations) if (!seen.has(String(site.key))) seen.set(String(site.key), site);
    return [...seen.values()];
  }, [products]);

  const query = search.trim().toLocaleLowerCase(lang);
  const filtered = products.filter((product) => {
    const stock = stockAt(product, location);
    const member = !location || stock > 0;
    const haystack = `${product.name} ${product.id} ${productCode(product.id)} ${product.qr_code ?? ''} ${product.details ?? ''}`.toLocaleLowerCase(lang);
    return member
      && (!query || haystack.includes(query))
      && (!category || product.categoryName === category)
      && (!status || (status === 'active' ? stock > 0 : stock === 0))
      && (!price || (price === 'low' ? Number(product.price) < LOW_PRICE : Number(product.price) >= LOW_PRICE));
  });
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selected = new Set(selectedQrIds);
  const statusBadge = (stock) => (
    <Badge text={stock > 0 ? (english ? 'Active' : 'نشط') : (english ? 'Out of stock' : 'نافد المخزون')} variant={stock > 0 ? 'success' : 'danger'} />
  );
  const productSwitch = (product, iconOnly) => (
    <VisibilitySwitch
      english={english}
      iconOnly={iconOnly}
      label={product.onlineVisible ? (english ? 'Hide Product' : 'إخفاء المنتج') : (english ? 'Show Product' : 'إظهار المنتج')}
      name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
      checked={product.onlineVisible}
      busy={publication?.busyKey === `product-${product.id}`}
      onChange={() => publication.onToggleProduct(product)}
    />
  );

  const headers = [
    { key: 'image', label: english ? 'Photo' : 'الصورة', render: (_, product) => (
      <span className={catalog.thumbWrap}>
        <CatalogImage product={product} className={catalog.thumb} resolveImage={resolveImage} />
        {photoCount(product) > 1 ? <span className={catalog.thumbCountBadge} role="img" aria-label={photoLabel(photoCount(product), english)}>{photoCount(product)}</span> : null}
      </span>
    ) },
    {
      key: 'name',
      label: english ? 'Product' : 'اسم المنتج',
      render: (_, product) => (
        <button type="button" className={catalog.productName} onClick={() => onOpenDetails(product)}>
          <strong>{product.name}</strong>
          <small dir="ltr">{productCode(product.id)}{product.qr_code ? ` · ${product.qr_code}` : ''}</small>
        </button>
      ),
    },
    ...(canPublish ? [{
      key: 'store',
      label: english ? 'Store' : 'المتجر',
      render: (_, product) => (location
        ? (english ? sites.find((site) => String(site.key) === location)?.nameEn : sites.find((site) => String(site.key) === location)?.name)
        : <SiteChips product={product} english={english} />),
    }] : []),
    { key: 'category', label: english ? 'Category' : 'التصنيف', render: (_, product) => <Badge text={product.categoryName || (english ? 'Uncategorized' : 'غير مصنف')} variant="gold" /> },
    { key: 'price', label: english ? 'Price' : 'السعر', render: (_, product) => money(product.price, english) },
    { key: 'stock', label: english ? 'Stock' : 'المخزون', render: (_, product) => pieces(stockAt(product, location), english) },
    { key: 'status', label: english ? 'Status' : 'الحالة', render: (_, product) => statusBadge(stockAt(product, location)) },
    ...(canPublish ? [{ key: 'publication', label: english ? 'Online' : 'الظهور أونلاين', render: (_, product) => productSwitch(product, true) }] : []),
    {
      key: 'actions',
      label: english ? 'Actions' : 'إجراءات',
      render: (_, product) => <RowActions product={product} english={english} qrSelected={selected.has(product.id)} onToggleQr={onToggleQr} actions={actions} ui={ui} qrClasses={qrClasses} />,
    },
  ];

  const resetFilters = () => {
    setSearch('');
    setCategory('');
    setStatus('');
    setPrice('');
    setLocation('');
    setPage(1);
  };
  const filterChange = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  return (
    <>
      <FilterBar
        lang={lang}
        resetIcon={RotateCcw}
        className={`${catalog.filters} ${!canPublish ? catalog.ownSiteFilters : ''}`}
        filters={[
          { type: 'search', label: english ? 'Search' : 'البحث', placeholder: english ? 'Search name or QR...' : 'بحث عن منتج أو رمز QR...', value: search, onChange: filterChange(setSearch) },
          ...(canPublish
            ? [{ type: 'select', label: english ? 'Store' : 'المتجر', value: location, onChange: filterChange(setLocation), options: sites.map((site) => ({ value: String(site.key), label: english ? site.nameEn : site.name })) }]
            : []),
          { type: 'select', label: english ? 'Category' : 'التصنيف', value: category, onChange: filterChange(setCategory), options: categories.map((name) => ({ value: name, label: name })) },
          {
            type: 'select',
            label: english ? 'Status' : 'الحالة',
            value: status,
            onChange: filterChange(setStatus),
            options: [
              { value: 'active', label: english ? 'Active' : 'نشط' },
              { value: 'empty', label: english ? 'Out of stock' : 'نافد المخزون' },
            ],
          },
          {
            type: 'select',
            label: english ? 'Price' : 'السعر',
            value: price,
            onChange: filterChange(setPrice),
            options: [
              { value: 'low', label: english ? 'Under $200' : 'أقل من 200 $' },
              { value: 'high', label: english ? '$200+' : '200 $ وأكثر' },
            ],
          },
        ]}
        onReset={resetFilters}
        activeCount={[search, category, status, price, location].filter(Boolean).length}
      />

      {selectionBar}

      <div className={`${catalog.tableCard} ${catalog.catalogTable}`}>
        {view === 'table' ? (
          <DataTable
            lang={lang}
            headers={headers}
            rows={pageRows}
            emptyState={emptyState}
            pagination={{ page: currentPage, pageSize, total: filtered.length, onPageChange: setPage, onPageSizeChange: (size) => { setPageSize(size); setPage(1); } }}
          />
        ) : (
          <div className={catalog.productGrid}>
            {pageRows.length ? null : emptyState}
            {pageRows.map((product) => (
              <article className={catalog.productCard} key={product.id}>
                <button type="button" className={catalog.cardPhoto} aria-label={product.name} onClick={() => onOpenDetails(product)}>
                  <CatalogImage product={product} resolveImage={resolveImage} />
                  {statusBadge(stockAt(product, location))}
                  {photoCount(product) > 1 ? <span className={catalog.cardPhotoCount}>{photoLabel(photoCount(product), english)}</span> : null}
                </button>
                <div className={catalog.cardContent}>
                  <h3 className={catalog.cardName}>{product.name}</h3>
                  <div className={catalog.cardMeta}>
                    <Badge text={product.categoryName || (english ? 'Uncategorized' : 'غير مصنف')} variant="gold" />
                    <strong>{money(product.price, english)}</strong>
                  </div>
                  <div className={catalog.cardFooter}>
                    <span>{english ? `Stock: ${stockAt(product, location)}` : `المخزون: ${pieces(stockAt(product, location), false)}`}</span>
                    <RowActions product={product} english={english} qrSelected={selected.has(product.id)} onToggleQr={onToggleQr} actions={actions} ui={ui} qrClasses={qrClasses} />
                  </div>
                  {canPublish ? (
                    <section className={catalog.cardPublication} aria-label={product.name}>
                      <h4>{english ? 'Online Visibility' : 'الظهور أونلاين'}</h4>
                      {productSwitch(product, false)}
                    </section>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {canPublish ? (
        <section className={catalog.publication} aria-label={english ? 'Store online visibility' : 'ظهور منتجات المتاجر أونلاين'}>
          <div className={catalog.publicationHeading}>
            <div>
              <h2>{english ? 'Store Online Visibility' : 'ظهور منتجات المتاجر أونلاين'}</h2>
              <p>{english ? 'Hiding a store hides all its products online while preserving per-item settings.' : 'إخفاء متجر هون بيخفي كل منتجاته أونلاين، وبيحافظ على إعدادات كل صنف.'}</p>
            </div>
            <Eye size={22} aria-hidden="true" />
          </div>
          <div className={catalog.storeSwitches}>
            {publication.sources.map((source, index) => (
              <span className={catalog.storeSwitchRow} key={source.store_id}>
                <VisibilitySwitch
                  english={english}
                  label={english ? source.nameEn : source.name}
                  name={english ? `Online visibility for all ${source.nameEn} products` : `ظهور كل منتجات ${source.name} أونلاين`}
                  checked={source.enabled}
                  busy={publication.busyKey === `source-${source.store_id}`}
                  onChange={() => publication.onToggleStore(source)}
                />
                {/* Sales-source priority (#66): the order in which online orders draw from each store. */}
                <span className={catalog.storeOrder}>
                  <button type="button" aria-label={english ? `Move ${source.nameEn} up the source order` : `رفع ${source.name} في ترتيب المصادر`} disabled={index === 0 || Boolean(publication.busyKey)} onClick={() => publication.onMoveStore(index, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
                  <button type="button" aria-label={english ? `Move ${source.nameEn} down the source order` : `خفض ${source.name} في ترتيب المصادر`} disabled={index === publication.sources.length - 1 || Boolean(publication.busyKey)} onClick={() => publication.onMoveStore(index, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
                </span>
              </span>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
