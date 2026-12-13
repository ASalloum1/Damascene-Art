// The staff transfer picker from #130 (StockTransfersPrototype, 24c50983), shared by
// both transfer screens. Only the products in the actor's transfer response belong here.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Package, Search } from 'lucide-react';
import { storeDisplayName } from './storeDisplayName.mjs';
import { productCode } from './productCode.mjs';
import { TransferBalances, transferQty } from './StockTransferParts.jsx';
import inventory from './inventoryTable.module.css';
import t from './stockTransfers.module.css';

function ProductSummary({ product, imageFor }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = imageFor(product.image);
  return (
    <>
      {src && failedSrc !== src
        ? <img src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} />
        : <Package size={24} aria-hidden="true" />}
      <span><strong><bdi>{product.name}</bdi></strong><small dir="ltr">{productCode(product.id)}</small></span>
    </>
  );
}

function TransferProductPicker({ products, selectedProduct, imageFor, english, onPick }) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const search = useRef(null);
  const results = useRef(null);
  const needle = query.trim().toLocaleLowerCase();
  // Sort just the picker, leaving the page's initial product choice intact.
  const sorted = useMemo(() => {
    const collator = new Intl.Collator(english ? 'en' : 'ar', { numeric: true, sensitivity: 'base' });
    return [...products].sort((a, b) => collator.compare(a.name, b.name));
  }, [products, english]);
  const matches = needle ? sorted.filter((product) =>
    `${product.name} ${product.id} QR-${productCode(product.id)}`.toLocaleLowerCase().includes(needle)
  ) : sorted;

  function navigate(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const options = results.current.querySelectorAll('button');
    const index = Array.prototype.indexOf.call(options, event.target);
    if (index < 0 && event.target !== search.current) return;
    event.preventDefault();
    if (event.key === 'ArrowDown') options[index + 1]?.focus();
    else if (index === 0) search.current.focus();
    else options[index < 0 ? options.length - 1 : index - 1]?.focus();
  }

  return (
    <div className={t.createForm} onKeyDown={navigate}>
      <div className={t.productPicker}>
        <label htmlFor={searchId}>{english ? 'Search product by name or SKU' : 'ابحث عن الصنف بالاسم أو الرقم'}</label>
        <div className={t.productSearch}>
          <Search size={18} aria-hidden="true" />
          <input
            ref={search} id={searchId} type="search" autoFocus autoComplete="off"
            placeholder={english ? 'e.g. Mosaic Box or DA-518' : 'مثال: صندوق موزاييك أو DA-518'}
            value={query} onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div ref={results} className={t.productResults} role="listbox" aria-label={english ? 'Product search results' : 'نتائج البحث عن الأصناف'}>
          {matches.map((product) => (
            <button key={product.id} type="button" role="option" aria-selected={selectedProduct?.id === product.id} onClick={() => onPick(product)}>
              <ProductSummary product={product} imageFor={imageFor} />
              {selectedProduct?.id === product.id ? <Check size={17} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
        {!matches.length ? <p role="status">{english ? 'No matching product found.' : 'ما لقينا صنف بهالاسم أو الرقم.'}</p> : null}
      </div>
    </div>
  );
}

export default function TransferCreateDialog({
  Modal, Button, isOpen, onClose, english, products, imageFor, selectedProduct, draft, onChange,
  source, sources, destinations, available, balances, formId, onSubmit, busy, error,
}) {
  const [picking, setPicking] = useState(false);
  const productButton = useRef(null);
  const tx = (ar, en) => (english ? en : ar);
  const senderOptions = sources ?? (source ? [source] : []);
  const siteOption = (site) => <option dir="auto" key={site.id} value={site.id}>{storeDisplayName(site, english)}</option>;
  const count = Number(draft.quantity);
  const disabled = !source || !selectedProduct || !destinations.some((site) => String(site.id) === draft.destinationId)
    || !Number.isInteger(count) || count < 1 || count > available;
  const BackArrow = english ? ArrowLeft : ArrowRight;
  const ForwardArrow = english ? ArrowRight : ArrowLeft;

  useLayoutEffect(() => {
    if (!picking) productButton.current?.focus();
  }, [picking]);

  useEffect(() => {
    if (!picking) return;
    // Handle Escape before the modal's document listener, even on its header button.
    function back(event) {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setPicking(false);
    }
    document.addEventListener('keydown', back, true);
    return () => document.removeEventListener('keydown', back, true);
  }, [picking]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => { setPicking(false); onClose(); }}
      title={picking ? (english ? 'Choose Product' : 'اختيار المنتج') : (english ? 'Transfer Stock' : 'نقل بضاعة')}
      size="lg" variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
      footer={picking ? (
        <div className={inventory.modalFooter}>
          <div className={inventory.modalFooterActions}>
            <Button type="button" variant="ghost" icon={BackArrow} onClick={() => setPicking(false)}>
              {tx('رجوع', 'Back')}
            </Button>
          </div>
        </div>
      ) : (
        <div className={t.transferFooter}>
          <span>{english ? 'Quantity is reserved after the actual sender confirms.' : 'الكمية بتنحجز بعد تأكيد المرسل الفعلي.'}</span>
          <button className={t.submitTransfer} type="submit" form={formId} aria-busy={busy} disabled={busy || disabled}>
            {english ? 'Create Transfer' : 'إنشاء تحويل'}
            <ForwardArrow size={17} aria-hidden="true" />
          </button>
        </div>
      )}
    >
      {picking ? (
        <TransferProductPicker
          products={products} selectedProduct={selectedProduct} imageFor={imageFor} english={english}
          onPick={(product) => { onChange('productId', String(product.id)); setPicking(false); }}
        />
      ) : (
        <>
          <form id={formId} className={t.createForm} onSubmit={onSubmit}>
            {error}
            <div className={t.productPicker}>
              <button ref={productButton} className={t.selectedProduct} type="button" disabled={busy} onClick={() => setPicking(true)}>
                {selectedProduct ? (
                  <>
                    <ProductSummary product={selectedProduct} imageFor={imageFor} />
                    {english ? 'Change product' : 'تغيير المنتج'}
                  </>
                ) : (english ? 'Choose product' : 'اختر المنتج')}
                <Search size={18} aria-hidden="true" />
              </button>
            </div>
            <div className={t.transferFields}>
              <label>
                {tx('من موقع', 'From location')}
                <select value={source?.id ?? ''} disabled={!sources} onChange={(event) => onChange('sourceId', event.target.value)}>
                  {senderOptions.map(siteOption)}
                </select>
              </label>
              <label>
                {tx('إلى موقع', 'To location')}
                <select value={draft.destinationId} onChange={(event) => onChange('destinationId', event.target.value)}>
                  {destinations.map(siteOption)}
                </select>
              </label>
            </div>
            <label>
              {tx('الكمية', 'Quantity')}
              <input type="number" min="1" max={selectedProduct ? available : undefined} step="1" value={draft.quantity} onChange={(event) => onChange('quantity', event.target.value)} />
            </label>
            {selectedProduct && source ? (
              <p className={t.transferAvailability}>
                {tx('المتاح من', 'Available at')} <bdi>{storeDisplayName(source, english)}</bdi>: {transferQty(available, english)}.
                {!sources && tx(' اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.', ' Destination name is shown while its stock remains private.')}
              </p>
            ) : null}
          </form>
          {selectedProduct ? <div className={t.modalBalances}>
            <TransferBalances productName={selectedProduct.name} rows={balances} locations={senderOptions} allLocations={Boolean(sources)} english={english} />
          </div> : null}
        </>
      )}
    </Modal>
  );
}
