import { countWords } from './countWords.mjs';
import { formatCurrency } from './staffCurrency.mjs';
// R-IMG Hub (e13c4f18) with real site balances, product codes and shared role adapters.
import { useMemo, useState } from 'react';
import { Package, QrCode } from 'lucide-react';
import SalesSourceOrder from './SalesSourceOrder.jsx';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import { productCode } from './productCode.mjs';
import Peek from './ui/Peek.jsx';
import c from './ui/controls.module.css';
import t from './ui/table.module.css';
import catalog from './productCatalog.module.css';

const LOW_PRICE = 200;

function CatalogImage({ product, className, resolveImage, width, height }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = resolveImage(product.image);
  return src && src !== failedSrc
    ? <img className={className} src={src} alt={product.name} width={width} height={height} loading="lazy" onError={() => setFailedSrc(src)} />
    : <span className={className} role="img" aria-label={product.name}><Package size={22} aria-hidden="true" /></span>;
}

/** `R-IMG` (#98): a card with more than one photo shows how many it has. */
const photoCount = (product) => product.images?.length ?? 0;
const photoLabel = (count, english) => countWords('photo', count, english ? 'en' : 'ar');
// The bare noun after a figure. Arabic «قطعة واحدة» and «قطعتان» would say the number a second time.
const pieceWord = (count, english) => (english ? countWords('piece', count, 'en') : countWords('piece', count < 3 ? 11 : count)).replace(/^[\d,]+\s/, '');

function RowActions({ product, english, qrSelected, onToggleQr, actions, ui }) {
  const name = product.name;
  const { ActionMenu } = ui;
  return (
    <div className={t.actions}>
      {onToggleQr ? <button
        type="button"
        className={`${c.icon} ${catalog.qr}`}
        aria-pressed={qrSelected}
        disabled={!product.qr_code}
        title={qrSelected
          ? (english ? 'Selected for QR printing (click to remove)' : 'محدّد لطباعة QR (اضغط للإلغاء)')
          : (english ? 'Select for QR label printing' : 'تحديد لطباعة ملصقات QR')}
        aria-label={qrSelected
          ? (english ? `Remove QR label for ${name}` : `إزالة ملصق QR للمنتج ${name}`)
          : (english ? `Select QR label for ${name}` : `تحديد ملصق QR للمنتج ${name}`)}
        onClick={() => onToggleQr(product)}
      >
        <QrCode size={18} strokeWidth={1.75} aria-hidden="true" />
      </button> : null}
      <ActionMenu label={english ? 'Options' : 'خيارات'} actions={actions(product)} />
    </div>
  );
}

const stockAt = (product, location) => (location ? product.locations.find((site) => String(site.key) === location)?.quantity ?? 0 : product.stock);

/**
 * @param products rows `{ id, name, details, image, price, categoryName, qr_code, stock, status, locations, onlineVisible }`
 * @param filters what `catalogFilters` read from the address; `onFilterChange({ field: value })` writes it back
 * @param publication roles that manage online visibility: `{ sources, onToggleStore, onMoveStore, onToggleProduct, busyKey }`
 * @param ui the app's `{ ActionMenu, Badge, DataTable, FilterBar }`; `onToggleQr` adds the #129 QR row button
 */
export default function ProductCatalog({ english, products, managesCardStatus = false, view, filters, onFilterChange, selectedQrIds = [], onToggleQr = null, actions, onOpenDetails, publication = null, selectionBar = null, emptyState = null, ui, resolveImage }) {
  const { Badge, DataTable, FilterBar } = ui;
  const [selectedId, setSelectedId] = useState(null);
  function openDetails(product) {
    setSelectedId(product.id);
    onOpenDetails(product);
  }
  function cardActions(product) {
    return actions(product).map((action) => ({
      ...action,
      onClick: () => {
        setSelectedId(product.id);
        action.onClick();
      },
    }));
  }
  const { q: search, category, status, price, location } = filters;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const canPublish = Boolean(publication);
  const lang = english ? 'en' : 'ar';

  // The Arabic name is the filter's value; the label follows the interface.
  const categories = useMemo(() => [...new Map(products
    .filter((product) => product.categoryName)
    .map((product) => [product.categoryName, english ? product.categoryNameEn : product.categoryName]))]
    .sort(([, a], [, b]) => a.localeCompare(b, lang)), [products, english, lang]);
  const hasUncategorized = useMemo(() => products.some((product) => !product.categoryName), [products]);
  const sites = useMemo(() => {
    const seen = new Map();
    for (const product of products) for (const site of product.locations) if (!seen.has(String(site.key))) seen.set(String(site.key), site);
    return [...seen.values()];
  }, [products]);

  // Card visibility is independent of the quantity available at a location.
  const statuses = {
    active: { value: 'active', label: english ? 'Active' : 'نشط', variant: 'success' },
    empty: { value: 'empty', label: english ? 'Out of stock' : 'نافد المخزون', variant: 'danger' },
    hidden: { value: 'hidden', label: english ? 'Hidden' : 'مخفي', variant: 'default' },
  };
  function cardStatus(product, stock) {
    if (managesCardStatus && product.status === 'hidden') return statuses.hidden;
    return stock > 0 ? statuses.active : statuses.empty;
  }

  const query = search.trim().toLocaleLowerCase(lang);
  const filtered = products.filter((product) => {
    const stock = stockAt(product, location);
    const member = !location || (product.locations.find((site) => String(site.key) === location)?.stocked ?? stock > 0); // ADR 0043: a 0 row stays
    const haystack = `${product.name} ${product.id} ${productCode(product.id)} ${product.qr_code ?? ''} ${product.details ?? ''}`.toLocaleLowerCase(lang);
    return member
      && (!query || haystack.includes(query))
      && (!category || (category === '__uncategorized__' ? !product.categoryName : product.categoryName === category))
      && (!status || status === cardStatus(product, stock).value)
      && (!price || (price === 'low' ? Number(product.price) < LOW_PRICE : Number(product.price) >= LOW_PRICE));
  });
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selected = new Set(selectedQrIds);
  function statusBadge(product) {
    const { label, variant } = cardStatus(product, stockAt(product, location));
    return <Badge text={label} variant={variant} />;
  }
  const productSwitch = (product, iconOnly) => (
    <VisibilitySwitch
      english={english}
      iconOnly={iconOnly}
      label={product.onlineVisible ? (english ? 'Online visible' : 'ظاهر أونلاين') : (english ? 'Hidden online' : 'مخفي أونلاين')}
      name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
      checked={product.onlineVisible}
      busy={publication?.busyKey === `product-${product.id}`}
      onChange={() => publication.onToggleProduct(product)}
    />
  );

  // One total in the row; the places that hold it open behind it.
  function stockFigure(product) {
    const count = stockAt(product, location);
    const parts = canPublish && product.locations.length > 1
      ? product.locations.map((site) => ({ key: site.key, label: <bdi>{english ? site.nameEn : site.name}</bdi>, value: site.quantity }))
      : null;
    // The column says «المخزون»; the unit is there for a reader who hears the row.
    const figure = <>{count}<span className="visually-hidden"> {pieceWord(count, english)}</span></>;
    return parts
      ? <Peek name={english ? `Stock of ${product.name}: ${count} ${pieceWord(count, english)}, by place` : `مخزون ${product.name}: ${count} ${pieceWord(count, english)}، حسب الموقع`} parts={parts}>{figure}</Peek>
      : figure;
  }

  const headers = [
    {
      key: 'image',
      label: english ? 'Photo' : 'الصورة',
      hideLabel: true,
      render: (_, card) => (
        <div className={catalog.thumbWrap}>
          <CatalogImage product={card} className={t.photo} resolveImage={resolveImage} width={40} height={40} />
          {photoCount(card) > 1 && (
            <span className={catalog.thumbCountBadge} role="img" aria-label={photoLabel(photoCount(card), english)}>
              {photoCount(card)}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'name',
      label: english ? 'Product' : 'اسم المنتج',
      render: (_, card) => (
        <button type="button" className={catalog.productName} onClick={() => openDetails(card)}>
          <strong><bdi>{card.name}</bdi></strong>
          <small><bdi dir="ltr">{productCode(card.id)}</bdi></small>
        </button>
      ),
    },
    { key: 'category', label: english ? 'Category' : 'التصنيف', render: (_, product) => (product.categoryName ? <bdi>{english ? product.categoryNameEn : product.categoryName}</bdi> : <span className={catalog.none}>{english ? 'Uncategorized' : 'غير مصنف'}</span>) },
    { key: 'price', label: english ? 'Price' : 'السعر', end: true, render: (_, product) => <bdi dir="ltr">{formatCurrency(product.price)}</bdi> },
    { key: 'stock', label: english ? 'Stock' : 'المخزون', end: true, render: (_, product) => stockFigure(product) },
    { key: 'status', label: english ? 'Status' : 'الحالة', render: (_, product) => statusBadge(product) },
    ...(canPublish ? [{ key: 'publication', label: english ? 'Online' : 'الظهور أونلاين', render: (_, product) => productSwitch(product, true) }] : []),
    {
      key: 'actions',
      label: english ? 'Actions' : 'إجراءات',
      hideLabel: true,
      edge: true,
      render: (_, product) => <RowActions product={product} english={english} qrSelected={selected.has(product.id)} onToggleQr={onToggleQr} actions={cardActions} ui={ui} />,
    },
  ];

  const changeFilters = (change) => {
    onFilterChange(change);
    setPage(1);
  };
  const filterChange = (field) => (value) => changeFilters({ [field]: value });

  return (
    <>
      <FilterBar
        lang={lang}
        filters={[
          { type: 'search', label: english ? 'Search' : 'البحث', placeholder: english ? 'Search name or QR…' : 'بحث عن منتج أو رمز QR…', value: search, onChange: filterChange('q') },
          ...(canPublish
            ? [{ type: 'select', label: english ? 'Store' : 'المتجر', value: location, onChange: filterChange('location'), options: sites.map((site) => ({ value: String(site.key), label: english ? site.nameEn : site.name })) }]
            : []),
          {
            type: 'select',
            label: english ? 'Category' : 'التصنيف',
            value: category,
            onChange: filterChange('category'),
            options: [
              ...(hasUncategorized ? [{ value: '__uncategorized__', label: english ? 'Uncategorized' : 'غير مصنف' }] : []),
              ...categories.map(([value, label]) => ({ value, label })),
            ],
          },
          {
            type: 'select',
            label: english ? 'Status' : 'الحالة',
            value: status,
            onChange: filterChange('status'),
            options: managesCardStatus ? Object.values(statuses) : [statuses.active, statuses.empty],
          },
          {
            type: 'select',
            label: english ? 'Price' : 'السعر',
            value: price,
            onChange: filterChange('price'),
            options: [
              { value: 'low', label: english ? 'Under $200' : 'أقل من $200' },
              { value: 'high', label: english ? '$200+' : '$200 وأكثر' },
            ],
          },
        ]}
        onReset={() => changeFilters({ q: '', category: '', status: '', price: '', location: '' })}
        activeCount={[search, category, status, price, location].filter(Boolean).length}
      />

      {selectionBar}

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
          {filtered.length ? null : emptyState}
          {filtered.map((card) => (
            <article className={`${catalog.productCard} ${selectedId === card.id ? catalog.selectedCard : ''}`} key={card.id}>
              <button type="button" className={catalog.cardPhoto} aria-label={card.name} onClick={() => openDetails(card)}>
                <CatalogImage product={card} resolveImage={resolveImage} width={320} height={180} />
                {statusBadge(card)}
                {photoCount(card) > 1 && (
                  <span className={catalog.cardPhotoCount}>{photoLabel(photoCount(card), english)}</span>
                )}
              </button>
              <div className={catalog.cardContent}>
                <h2 className={catalog.cardName}><bdi>{card.name}</bdi></h2>
                <div className={catalog.cardMeta}>
                  <span>{card.categoryName ? <bdi>{english ? card.categoryNameEn : card.categoryName}</bdi> : (english ? 'Uncategorized' : 'غير مصنف')}</span>
                  <strong><bdi dir="ltr">{formatCurrency(card.price)}</bdi></strong>
                </div>
                <div className={catalog.cardFooter}>
                  <span>{english ? `Stock: ${stockAt(card, location)}` : `المخزون: ${countWords('piece', stockAt(card, location))}`}</span>
                  <RowActions product={card} english={english} qrSelected={selected.has(card.id)} onToggleQr={onToggleQr} actions={cardActions} ui={ui} />
                </div>
                {canPublish && (
                  <div className={catalog.cardPublication}>{productSwitch(card, false)}</div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {canPublish ? (
        <section className={catalog.publication} aria-label={english ? 'Store online visibility' : 'ظهور منتجات المتاجر أونلاين'}>
          <h2>{english ? 'Store Online Visibility' : 'ظهور منتجات المتاجر أونلاين'}</h2>
          <p>{english ? 'Hiding a store hides all its products online while preserving per-item settings.' : 'إخفاء متجر هنا يُخفي كل منتجاته أونلاين، ويحافظ على إعدادات كل منتج.'}</p>
          <SalesSourceOrder english={english} publication={publication} />
        </section>
      ) : null}
    </>
  );
}
