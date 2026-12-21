// ProductIntakeDialogPrototype (R-IMG e13c4f18) and the R-QR fc183b12 inline toggle.
import { useId, useState } from 'react';
import { ArrowLeft, ArrowRight, Package, QrCode } from 'lucide-react';
import CategoryPickerField from './CategoryPickerField.jsx';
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
        <h3><bdi>{selected.name}</bdi></h3>
        <p>
          {!selected.qr_code && <><bdi dir="ltr">{productCode(selected.id)}</bdi> · </>}
          {moneyText(selected.price, english)}
        </p>
        <p dir={selected.details ? 'auto' : undefined}>{selected.details || (english ? 'No details recorded' : 'لا توجد مواصفات مسجلة')}</p>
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

/** The English name's limit, as the server's ProductNameTranslator::MAX_LENGTH (ADR 0038). */
const ENGLISH_NAME_MAX = 70;

/**
 * #264 (ADR 0038): the Admin's optional English name, with the owner's naming rule of
 * 13 Dec 2026 as hints. Without one the site translates the Arabic name on the queue.
 */
function EnglishNameField({ draft, english, change, errors, nameHintId }) {
  const id = useId();
  return (
    <>
      <p id={nameHintId} className={styles.hint}>
        {english
          ? 'The product type, then its material, then what sets it apart, in 3 to 7 words. Example: '
          : 'نوع المنتج ثم المادة ثم السمة المميزة، من 3 إلى 7 كلمات. مثال: '}
        <bdi dir="rtl">صينية نحاس محفورة، دائرية 40 سم</bdi>
      </p>
      <label className={styles.field}>
        {english ? 'English name (optional)' : 'الاسم بالإنجليزية (اختياري)'}
        <input dir="ltr" lang="en" maxLength={ENGLISH_NAME_MAX} value={draft.name_en} aria-describedby={`${id}-hint`}
          onChange={(event) => change('name_en', event.target.value)} />
        <FieldError message={errors.name_en} />
      </label>
      <p id={`${id}-hint`} className={styles.hint}>
        {english
          ? 'Leave it empty and the site translates the Arabic name. Example: '
          : 'إن تركته فارغاً، يترجم الموقع الاسم العربي تلقائياً. مثال: '}
        <bdi dir="ltr">Engraved Copper Tray, Round, 40 cm</bdi>
      </p>
    </>
  );
}

export function ProductFields({ draft, english, change, priceLabel, errors, detailsRequired = true, withEnglishName = false, withOrderLimit = false, categories, theme, busy, editVariant }) {
  const nameHintId = useId();
  const limitId = useId();
  const pricing = (
    <>
      <label className={styles.field}>
        {priceLabel}
        <input required type="number" min="0" step="0.01" value={draft.price} onChange={(event) => change('price', event.target.value)} />
        <FieldError message={errors.price} />
      </label>
      {withOrderLimit && (
        <div className={styles.field}>
          <label htmlFor={limitId}>{english ? 'Max quantity per order' : 'أقصى كمية بالطلب'}</label>
          <input id={limitId} dir="ltr" inputMode="numeric" value={draft.max_quantity_per_order}
            aria-invalid={Boolean(errors.max_quantity_per_order)} aria-describedby={`${limitId}-hint`}
            onChange={(event) => change('max_quantity_per_order', event.target.value)} />
          <div id={`${limitId}-hint`} className={styles.hint}>
            {errors.max_quantity_per_order
              ? <FieldError message={errors.max_quantity_per_order} />
              : (english ? 'Leave blank to use the global limit.' : 'اتركه فارغاً لاستخدام الحد العام.')}
          </div>
        </div>
      )}
    </>
  );
  return (
    <>
      <label className={styles.field}>
        {english ? 'Product Name' : 'اسم الصنف'}
        <input dir="auto" required maxLength={255} value={draft.name} onChange={(event) => change('name', event.target.value)}
          aria-describedby={withEnglishName ? nameHintId : undefined} />
        <FieldError message={errors.name} />
      </label>
      {withEnglishName && <EnglishNameField draft={draft} english={english} change={change} errors={errors} nameHintId={nameHintId} />}
      {categories && (
        <CategoryPickerField
          categories={categories}
          value={draft.category_id ?? ''}
          onChange={(nextValue) => change('category_id', nextValue)}
          english={english}
          theme={theme}
          disabled={busy}
          error={errors.category_id}
        />
      )}
      <label className={styles.field}>
        {english ? 'Material & Specifications' : 'المادة والمواصفات'}
        <textarea dir="auto" required={detailsRequired} maxLength={10000} rows={editVariant ? 1 : 3}
          className={editVariant ? styles.growingDetails : undefined}
          value={draft.details} onChange={(event) => change('details', event.target.value)} />
        <FieldError message={errors.details} />
      </label>
      {editVariant ? <div className={styles.pricing}>{pricing}</div> : pricing}
    </>
  );
}

export default function ProductIntakeDialog({
  ui, english, theme, selected, imageSrc, draft, change, errors, onClose, onSubmit, busy,
  footerNote, submitLabel, locations, location, loadError, retry, qrEnabled, setQrEnabled, withEnglishName = false, withOrderLimit = false, categories, children,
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
            <ProductFields draft={draft} english={english} change={change} errors={errors} withEnglishName={withEnglishName}
              categories={categories} theme={theme} busy={busy} withOrderLimit={withOrderLimit}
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
              <input dir="auto" readOnly value={location} />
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
