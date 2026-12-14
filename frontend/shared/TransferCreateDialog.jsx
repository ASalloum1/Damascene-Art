// The staff transfer form from #130 (StockTransfersPrototype, 24c50983), shared by
// both transfer screens. Only the products in the actor's transfer response belong here.
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Package, Search } from 'lucide-react';
import { storeDisplayName } from './storeDisplayName.mjs';
import { productCode } from './productCode.mjs';
import { TransferBalances, transferQty } from './StockTransferParts.jsx';
import StaffCatalogPicker, { PickerFooter } from './StaffCatalogPicker.jsx';
import useProductPicker from './useProductPicker.js';
import TransferTriggerVariant from './TransferTriggerVariants.jsx';
import usePickerVariant, { preview } from './usePickerVariant.js';
import PickerPreviewFooter from './PickerPreviewFooter.jsx';
import t from './stockTransfers.module.css';

function ProductSummary({ product, imageFor }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = imageFor(product.image);
  return (
    <>
      {src && failedSrc !== src
        ? <img src={src} alt="" width={46} height={46} loading="lazy" onError={() => setFailedSrc(src)} />
        : <Package size={24} aria-hidden="true" />}
      <span>
        <strong><bdi>{product.name}</bdi></strong>
        <small><bdi dir="ltr" translate="no">{productCode(product.id)}</bdi></small>
      </span>
    </>
  );
}

export default function TransferCreateDialog({
  Modal, Button, isOpen, onClose, english, products, imageFor, selectedProduct, draft, onChange,
  source, sources, destinations, available, balances, formId, onSubmit, busy, error,
}) {
  const { picking, trigger, openPicker, closePicker } = useProductPicker();
  const variant = usePickerVariant('triggerVariant');
  const summary = selectedProduct && <ProductSummary product={selectedProduct} imageFor={imageFor} />;
  const tx = (ar, en) => (english ? en : ar);
  const senderOptions = sources ?? (source ? [source] : []);
  const siteOption = (site) => <option dir="auto" key={site.id} value={site.id}>{storeDisplayName(site, english)}</option>;
  const count = Number(draft.quantity);
  const disabled = !source || !selectedProduct || !destinations.some((site) => String(site.id) === draft.destinationId)
    || !Number.isInteger(count) || count < 1 || count > available;
  const ForwardArrow = english ? ArrowRight : ArrowLeft;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => { closePicker(); onClose(); }}
      title={picking ? (english ? 'Choose Product' : 'اختيار المنتج') : (english ? 'Transfer Stock' : 'نقل بضاعة')}
      size="lg" variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
      footer={picking ? (
        <PickerFooter Button={Button} english={english} onBack={closePicker} />
      ) : (
        <PickerPreviewFooter parameter="triggerVariant" variant={variant} english={english} busy={busy}>
          <div className={t.transferFooter}>
            <span>{english ? 'Quantity is reserved after the actual sender confirms.' : 'الكمية بتنحجز بعد تأكيد المرسل الفعلي.'}</span>
            <button className={t.submitTransfer} type="submit" form={formId} aria-busy={busy} disabled={busy || disabled}>
              {english ? 'Create Transfer' : 'إنشاء تحويل'}
              <ForwardArrow size={17} aria-hidden="true" />
            </button>
          </div>
        </PickerPreviewFooter>
      )}
    >
      {picking ? (
        <StaffCatalogPicker
          products={products} selectedId={selectedProduct?.id} imageFor={imageFor} english={english}
          onPick={(product) => { onChange('productId', String(product.id)); closePicker(); }}
        />
      ) : (
        <>
          <form id={formId} className={t.createForm} onSubmit={onSubmit}>
            {error}
            <div className={t.productPicker}>
              {!preview || variant === 'a' ? (
                <button ref={trigger} className={t.selectedProduct} type="button" disabled={busy} onClick={openPicker}>
                  {summary}
                  {selectedProduct ? tx('تغيير المنتج', 'Change product') : tx('اختر المنتج', 'Choose product')}
                  <Search size={18} aria-hidden="true" />
                </button>
              ) : (
                <TransferTriggerVariant variant={variant} english={english} ref={trigger} disabled={busy} onClick={openPicker}>
                  {summary}
                </TransferTriggerVariant>
              )}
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
