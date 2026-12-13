// ProductIntakeDialogPrototype (R-IMG e13c4f18) and the R-QR fc183b12 inline toggle.
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Package, QrCode } from 'lucide-react';
import { productCode } from './productCode.mjs';
import { moneyText } from './productRequestLabels.js';
import intake from './productIntake.module.css';
import styles from './ProductForm.module.css';

export function FieldError({ message }) {
  return message ? <span role="alert" className={styles.error}>{message}</span> : null;
}

export function ProductSummary(props) {
  const { selected, english, imageSrc, QrCodePreview } = props;
  const [failed, setFailed] = useState(false);
  return (
    <div className={styles.summary}>
      {imageSrc && !failed
        ? <img className={styles.photo} src={imageSrc} alt={selected.name} onError={() => setFailed(true)} />
        : <span className={styles.photo}><Package aria-hidden="true" size={40} /></span>}
      <div>
        <h3>{selected.name}</h3>
        <p>
          {!selected.qr_code && <><bdi dir="ltr">{productCode(selected.id)}</bdi> · </>}
          {moneyText(selected.price, english)}
        </p>
        <p>{selected.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
      </div>
      {selected.qr_code && (
        <div className={styles.summaryQr}>
          <QrCodePreview value={selected.qr_code} size={86} label={english ? `QR code for ${selected.name}` : `رمز QR للصنف ${selected.name}`} />
          <bdi dir="ltr" className={intake.qrCodeBadgeLarge}>{selected.qr_code}</bdi>
        </div>
      )}
    </div>
  );
}

export function ProductFields({ draft, english, change, priceLabel, errors, detailsRequired = true }) {
  return (
    <>
      <label className={styles.field}>
        {english ? 'Product Name' : 'اسم الصنف'}
        <input required maxLength={255} value={draft.name} onChange={(event) => change('name', event.target.value)} />
        <FieldError message={errors.name} />
      </label>
      <label className={styles.field}>
        {english ? 'Material & Specifications' : 'المادة والمواصفات'}
        <textarea required={detailsRequired} maxLength={10000} rows="3" value={draft.details} onChange={(event) => change('details', event.target.value)} />
        <FieldError message={errors.details} />
      </label>
      <label className={styles.field}>
        {priceLabel}
        <input required type="number" min="0" step="0.01" value={draft.price} onChange={(event) => change('price', event.target.value)} />
        <FieldError message={errors.price} />
      </label>
    </>
  );
}

export default function ProductIntakeDialog({
  ui, english, theme, selected, imageSrc, draft, change, errors, onClose, onSubmit, busy,
  footerNote, submitLabel, locations, location, loadError, retry, qrEnabled, setQrEnabled, children,
}) {
  const { Button, Modal, QrCodePreview } = ui;
  const admin = Boolean(locations);
  const formId = admin ? 'admin-direct-add' : 'intake-form';
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      closeOnBackdrop={!busy}
      title={!selected ? (english ? 'Add New Product' : 'إضافة صنف جديد') : (english ? 'Add Batch to Existing Product' : 'إضافة دفعة لصنف موجود')}
      variant="approved-restock"
      theme={theme}
      closeLabel={english ? 'Close' : 'إغلاق'}
      dir={english ? 'ltr' : 'rtl'}
      size="lg"
      footer={(
        <div className={styles.formFooter}>
          <span>{footerNote}</span>
          <Button type="submit" form={formId} icon={english ? ArrowRight : ArrowLeft} iconPosition="end"
            disabled={admin && !locations.length} loading={busy}>{submitLabel}</Button>
        </div>
      )}
    >
      <form id={formId} className={`${styles.form} ${intake.intakeWindow}`} onSubmit={onSubmit}>
        {selected ? (
          <ProductSummary selected={selected} english={english} imageSrc={imageSrc} QrCodePreview={QrCodePreview} />
        ) : (
          <>
            {children}
            <ProductFields draft={draft} english={english} change={change} errors={errors}
              priceLabel={admin ? (english ? 'Approved price' : 'السعر المعتمد') : (english ? 'Suggested price' : 'السعر المقترح')} />
          </>
        )}
        <div className={styles.fields}>
          <label className={styles.field}>
            {admin ? (english ? 'Quantity' : 'الكمية') : (english ? 'Incoming quantity' : 'الكمية الواردة')}
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              required
              value={draft.quantity}
              onChange={(event) => change('quantity', event.target.value)}
            />
            <FieldError message={errors.quantity} />
          </label>
          <label className={styles.field}>
            {admin ? (english ? 'Location' : 'الموقع') : (english ? 'Stock Location' : 'موقع الكمية')}
            {admin ? (
              <select required value={draft.store_id} onChange={(event) => change('store_id', event.target.value)}>
                <option value="">{english ? 'Choose a store or the warehouse' : 'اختر متجرًا أو مستودعًا'}</option>
                {locations.map((site) => (
                  <option key={site.id} value={site.id}>{site.name}{site.kind === 'warehouse' ? (english ? ' · Warehouse' : ' · مستودع') : ''}</option>
                ))}
              </select>
            ) : (
              <input readOnly value={location} />
            )}
            <FieldError message={errors.store_id} />
          </label>
        </div>
        {loadError && (
          <div className={styles.retry} role="alert">
            {english ? 'Locations could not be loaded.' : 'تعذّر تحميل المواقع.'}
            <Button size="sm" variant="outline" onClick={retry}>{english ? 'Retry' : 'إعادة المحاولة'}</Button>
          </div>
        )}
        {!selected && (
          <section className={styles.inlineQrBox} aria-labelledby="product-qr-heading">
            <div className={styles.inlineQrHeader}>
              <div className={styles.inlineQrTitle}>
                <QrCode size={20} aria-hidden="true" />
                <div>
                  <strong id="product-qr-heading">{english ? 'Shared Product QR Code (Optional)' : 'رمز QR مشترك للصنف (اختياري)'}</strong>
                  <small>{english ? 'One code shared across all units of this SKU for POS scanning & label sheets' : 'رمز واحد مشترك بين كل وحدات الصنف لمسح البيع الحضوري وطباعة الملصقات'}</small>
                </div>
              </div>
              <button
                type="button"
                className={styles.qrToggleBtn}
                aria-pressed={qrEnabled}
                onClick={() => setQrEnabled(!qrEnabled)}
              >
                {qrEnabled ? (english ? 'Enabled' : 'مفعّل') : (english ? 'Enable QR' : 'تفعيل QR')}
              </button>
            </div>
          </section>
        )}
      </form>
    </Modal>
  );
}
