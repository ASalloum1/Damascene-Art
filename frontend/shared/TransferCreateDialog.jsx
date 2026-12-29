// The staff transfer form from #130 (StockTransfersPrototype, 24c50983), shared by
// both transfer screens. Only the products in the actor's transfer response belong here.
import { useId, useState } from 'react';
import { ArrowLeft, ArrowRight, LayoutGrid, Package } from 'lucide-react';
import { storeDisplayName } from './storeDisplayName.mjs';
import { productCode } from './productCode.mjs';
import { draftChanged } from './draftChanged.mjs';
import { TransferBalances, quantityProblem, transferQty } from './StockTransferParts.jsx';
import { useUnsavedChanges } from './unsavedChanges.js';
import StaffCatalogPicker, { PickerFooter } from './StaffCatalogPicker.jsx';
import useProductPicker from './useProductPicker.js';
import c from './ui/controls.module.css';
import PickField from './ui/PickField.jsx';
import t from './stockTransfers.module.css';

function ProductSummary({ product, imageFor }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const src = imageFor(product.image);
  return (
    <>
      {src && failedSrc !== src
        ? <img src={src} alt="" width={46} height={46} loading="lazy" onError={() => setFailedSrc(src)} />
        : <Package size={24} aria-hidden="true" />}
      <span className={t.productSummary}>
        <strong><bdi dir="auto">{product.name}</bdi></strong>
        <small><bdi dir="ltr" translate="no">{productCode(product.id)}</bdi></small>
      </span>
    </>
  );
}

/** Mount it only while it is open: the draft it opens with is what counts as untouched. */
export default function TransferCreateDialog({
  Modal, Button, onClose, english, products, imageFor, selectedProduct, draft, onChange,
  source, sources, destinations, available, balances, formId, onSubmit, busy, error, refusal,
}) {
  const { picking, trigger, openPicker, closePicker } = useProductPicker();
  const [opened] = useState(draft);
  const edited = draftChanged(draft, opened);
  const { requestClose } = useUnsavedChanges(edited, onClose);
  const quantityErrorId = useId();
  const tx = (ar, en) => (english ? en : ar);
  const senderOptions = sources ?? (source ? [source] : []);
  const siteOptions = (sites) => sites.map((site) => ({ value: String(site.id), label: storeDisplayName(site, english) }));
  const findSite = {
    searchLabel: tx('ابحث في المواقع', 'Search locations'),
    empty: (typed) => (english ? <>No location matches “{typed}”.</> : <>لا يوجد موقع مطابق لـ «{typed}».</>),
  };
  const wrongQuantity = quantityProblem(draft.quantity, available, english);
  const disabled = !source || !selectedProduct || !destinations.some((site) => String(site.id) === draft.destinationId)
    || Boolean(wrongQuantity);
  // Without a product there is no limit to name yet, and the line below already says when none is left.
  const quantityError = selectedProduct && available > 0 ? wrongQuantity : null;
  const ForwardArrow = english ? ArrowRight : ArrowLeft;

  return (
    <Modal
      isOpen
      onClose={busy ? undefined : () => { closePicker(); requestClose(); }}
      title={picking ? (english ? 'Choose Product' : 'اختيار المنتج') : (english ? 'Transfer Stock' : 'نقل بضاعة')}
      size="lg" variant="approved-restock" dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
      footer={picking ? (
        <PickerFooter Button={Button} english={english} onBack={closePicker} />
      ) : (
        <div className={t.transferFooter}>
          <span>{english ? 'Quantity is reserved after the actual sender confirms.' : 'تُحجز الكمية بعد تأكيد المرسل الفعلي.'}</span>
          <Button type="submit" form={formId} loading={busy} disabled={disabled || Boolean(refusal)}>
            {english ? 'Create Transfer' : 'إنشاء تحويل'}
            <ForwardArrow size={17} aria-hidden="true" />
          </Button>
        </div>
      )}
    >
      {refusal}
      {picking ? (
        <div data-edited={edited}>
          <StaffCatalogPicker
            products={products} selectedId={selectedProduct?.id} imageFor={imageFor} english={english}
            onPick={(product) => { onChange('productId', String(product.id)); closePicker(); }}
          />
        </div>
      ) : (
        <>
          <form id={formId} className={t.createForm} data-edited={edited} onSubmit={onSubmit} noValidate>
            {error}
            <button ref={trigger} className={t.selectedProduct} type="button" disabled={busy} onClick={openPicker}>
              {selectedProduct ? (
                <ProductSummary product={selectedProduct} imageFor={imageFor} />
              ) : (
                <strong aria-hidden="true">{tx('المنتج', 'Product')}</strong>
              )}
              <span className={t.productAction}>
                <LayoutGrid size={17} aria-hidden="true" />
                {selectedProduct ? tx('تغيير المنتج', 'Change product') : tx('اختر المنتج', 'Choose product')}
              </span>
            </button>
            <div className={t.transferFields}>
              <PickField {...findSite} label={tx('من موقع', 'From location')} options={siteOptions(senderOptions)} value={String(source?.id ?? '')} disabled={!sources} onChange={(id) => onChange('sourceId', id)} />
              <PickField {...findSite} label={tx('إلى موقع', 'To location')} options={siteOptions(destinations)} value={draft.destinationId} onChange={(id) => onChange('destinationId', id)} />
            </div>
            <label>
              {tx('الكمية', 'Quantity')}
              <input
                className={c.field} type="number" min="1" max={selectedProduct ? available : undefined} step="1" value={draft.quantity}
                aria-invalid={Boolean(quantityError)} aria-describedby={quantityError ? quantityErrorId : undefined}
                onChange={(event) => onChange('quantity', event.target.value)}
              />
            </label>
            {quantityError ? <span id={quantityErrorId} className={t.receiptError} role="alert">{quantityError}</span> : null}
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
