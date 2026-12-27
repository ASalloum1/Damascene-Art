import { countWords } from './countWords.mjs';
import { formatCurrency } from './staffCurrency.mjs';
// R-IMG Hub (e13c4f18) with real site balances, product codes and shared role adapters.
import { useMemo, useState } from 'react';
import { Package, QrCode } from 'lucide-react';
import SalesSourceOrder from './SalesSourceOrder.jsx';
import VisibilitySwitch from './VisibilitySwitch.jsx';
import { pressedRow } from './pressedRow.mjs';
import { productCode } from './productCode.mjs';
import { cardState, stockAt } from './productFilters.mjs';
import { stockLevel } from './stockLevel.mjs';
import ProductState, { productStateWord } from './ProductState.jsx';
import StockRequested from './StockRequested.jsx';
import EmptyList from './ui/EmptyList.jsx';
import Peek from './ui/Peek.jsx';
import c from './ui/controls.module.css';
import t from './ui/table.module.css';
import catalog from './productCatalog.module.css';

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

/**
 * @param products rows `{ id, name, details, image, price, categoryName, qr_code, stock, status, locations, onlineVisible }`
 * @param listed those of them under the filters, from `catalogList`; the opened product steps through the same list
 * @param openId the product that is open beside the list: its row is marked, and the table turns to its page
 * @param requested what was asked for and has not come yet, from `openRestocks`
 * @param stockHead what the stock counts, where that is not simply the pieces on the shelves
 * @param filters what `catalogFilters` read from the address; `onFilterChange({ field: value })` writes it back
 * @param publication roles that manage online visibility: `{ sources, onToggleStore, onMoveStore, onToggleProduct, busyKey }`
 * @param {() => void} [onAdd] starts the first product, for the role that can
 * @param ui the app's `{ ActionMenu, DataTable, FilterBar }`; `onToggleQr` adds the #129 QR row button
 */
export default function ProductCatalog({ english, products, listed, openId = null, requested, stockHead, view, filters, onFilterChange, selectedQrIds = [], onToggleQr = null, actions, onOpenDetails, publication = null, selectionBar = null, onAdd, ui, resolveImage }) {
  const { DataTable, FilterBar } = ui;
  const [selectedId, setSelectedId] = useState(null);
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
  // The list follows the opened product, also to its next page, so it closes where it stands.
  const [followed, setFollowed] = useState(null);
  if (openId !== followed) {
    setFollowed(openId);
    const at = listed.findIndex((product) => product.id === openId);
    if (at >= 0) {
      setSelectedId(openId);
      setPage(Math.floor(at / pageSize) + 1);
    }
  }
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

  const lastPage = Math.max(1, Math.ceil(listed.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const pageRows = listed.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selected = new Set(selectedQrIds);
  const statusBadge = (product) => <ProductState state={cardState(product, stockAt(product, location))} english={english} />;
  const nameButton = (product) => (
    <button type="button" className={catalog.productName} data-product={product.id} onClick={() => onOpenDetails(product)}>
      <strong><bdi>{product.name}</bdi></strong>
      <small><bdi dir="ltr">{productCode(product.id)}</bdi></small>
    </button>
  );
  const productSwitch = (product, label) => (
    <VisibilitySwitch
      english={english}
      label={label}
      name={english ? `Online visibility of ${product.name}` : `ظهور ${product.name} أونلاين`}
      checked={product.onlineVisible}
      busy={publication?.busyKey === `product-${product.id}`}
      onChange={() => publication.onToggleProduct(product)}
    />
  );

  // One total in the row; the places that hold it open behind it, also when it is one place.
  function stockFigure(product) {
    const count = stockAt(product, location);
    const parts = canPublish && product.locations.length
      ? product.locations.map((site) => ({ key: site.key, label: <bdi>{english ? site.nameEn : site.name}</bdi>, value: site.quantity }))
      : null;
    // The column says what is counted; the unit is there for a reader who hears the row.
    const words = countWords('piece', count, english ? 'en' : 'ar');
    const unit = /^[\d,]+( .+)$/.exec(words)?.[1]; // «قطعة واحدة» and «قطعتان» carry no digit
    const level = stockLevel(count);
    const figure = unit
      ? <span className={catalog.figure} data-level={level}>{count}<span className="visually-hidden">{unit}</span></span>
      : <><span className={catalog.figure} data-level={level} aria-hidden="true">{count}</span><span className="visually-hidden">{words}</span></>;
    return parts
      ? <Peek name={english ? `Stock of ${product.name}: ${words}, by place` : `مخزون ${product.name}: ${words}، حسب الموقع`} parts={parts}>{figure}</Peek>
      : figure;
  }

  const headers = [
    {
      key: 'name',
      label: english ? 'Product' : 'اسم المنتج',
      width: '30%',
      render: (_, card) => (
        <div className={catalog.product}>
          <div className={catalog.thumbWrap}>
            <CatalogImage product={card} className={t.photo} resolveImage={resolveImage} width={40} height={40} />
            {photoCount(card) > 1 && (
              <span className={catalog.thumbCountBadge} role="img" aria-label={photoLabel(photoCount(card), english)}>
                {photoCount(card)}
              </span>
            )}
          </div>
          {nameButton(card)}
        </div>
      ),
    },
    { key: 'category', label: english ? 'Category' : 'التصنيف', render: (_, product) => (product.categoryName ? <bdi>{english ? product.categoryNameEn : product.categoryName}</bdi> : <span className={catalog.none}>{english ? 'Uncategorized' : 'غير مصنف'}</span>) },
    { key: 'price', label: english ? 'Price' : 'السعر', end: true, render: (_, product) => <bdi dir="ltr">{formatCurrency(product.price)}</bdi> },
    { key: 'stock', label: stockHead ?? (english ? 'Stock' : 'المخزون'), end: true, render: (_, product) => stockFigure(product) },
    {
      key: 'status',
      label: english ? 'Status' : 'الحالة',
      render: (_, product) => <>{statusBadge(product)}<StockRequested requests={requested?.get(product.id)} english={english} named={canPublish} /></>,
    },
    ...(canPublish ? [{ key: 'publication', label: english ? 'Online' : 'الظهور أونلاين', fit: true, render: (_, product) => productSwitch(product) }] : []),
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
  const resetFilters = () => changeFilters({ q: '', category: '', status: '', price: '', location: '' });
  const filterChange = (field) => (value) => changeFilters({ [field]: value });
  const emptyState = (
    <EmptyList icon={Package} english={english} filtered={products.length > 0} onClear={resetFilters}
      noMatch={english ? 'No products match' : 'لا توجد منتجات مطابقة'} none={english ? 'No products yet' : 'لا توجد منتجات بعد'}
      hint={english ? 'A product appears here with its photo, price and stock.' : 'يظهر المنتج هنا بصورته وسعره ومخزونه.'}
      actionLabel={onAdd ? (english ? 'Add Product' : 'إضافة منتج') : undefined} onAction={onAdd} />
  );

  return (
    <>
      <FilterBar
        lang={lang}
        filters={[
          { type: 'search', label: english ? 'Search' : 'البحث', placeholder: english ? 'Search name or QR…' : 'بحث عن منتج أو رمز QR…', value: search, onChange: filterChange('q') },
          ...(canPublish
            ? [{ type: 'select', label: english ? 'Location' : 'الموقع', value: location, onChange: filterChange('location'), options: sites.map((site) => ({ value: String(site.key), label: english ? site.nameEn : site.name })) }]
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
            options: ['active', 'low', 'empty', 'hidden', ...(canPublish ? ['offline'] : [])].map((state) => ({ value: state, label: productStateWord(state, english) })),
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
        onReset={resetFilters}
        activeCount={[search, category, status, price, location].filter(Boolean).length}
      />

      {selectionBar}

      {view === 'table' ? (
        <div className={catalog.table}>
          <DataTable
            lang={lang}
            headers={headers}
            rows={pageRows}
            selected={openId ? [openId] : undefined}
            onOpen={onOpenDetails}
            emptyState={emptyState}
            pagination={{ page: currentPage, pageSize, total: listed.length, onPageChange: setPage, onPageSizeChange: (size) => { setPageSize(size); setPage(1); } }}
          />
        </div>
      ) : (
        <div className={catalog.productGrid}>
          {listed.length ? null : emptyState}
          {listed.map((card) => (
            <article className={`${catalog.productCard} ${selectedId === card.id ? catalog.selectedCard : ''}`} key={card.id}
              onClick={(event) => { if (pressedRow(event)) onOpenDetails(card); }}>
              <button type="button" className={catalog.cardPhoto} aria-label={card.name} data-product={card.id} onClick={() => onOpenDetails(card)}>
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
                <StockRequested requests={requested?.get(card.id)} english={english} named={canPublish} />
                {canPublish && (
                  <div className={catalog.cardPublication}>{productSwitch(card, card.onlineVisible ? (english ? 'Online visible' : 'ظاهر أونلاين') : (english ? 'Hidden online' : 'مخفي أونلاين'))}</div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {canPublish ? (
        <section className={catalog.publication} aria-label={english ? 'Store online visibility' : 'ظهور منتجات المتاجر أونلاين'}>
          <h2>{english ? 'Store Online Visibility' : 'ظهور منتجات المتاجر أونلاين'}</h2>
          <p>{english ? 'Stopping a store here hides all its products online and keeps the settings of each product.' : 'إيقاف متجر هنا يُخفي كل منتجاته أونلاين، ويحافظ على إعدادات كل منتج.'}</p>
          <SalesSourceOrder english={english} publication={publication} />
        </section>
      ) : null}
    </>
  );
}
